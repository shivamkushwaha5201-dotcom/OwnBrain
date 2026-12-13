#!/bin/bash
set -eu
umask 077
cd "$(dirname "$0")"
repo="$PWD"
runtime="$repo/.local-runtime"
mkdir -p "$runtime"
export XDG_CACHE_HOME="$runtime/cache"
export PATH="$runtime/bin:$PATH"
export LLAMA_OFFLINE=1
export NODE_ENV=production PERSONAL_LOCAL=true DISABLE_TELEMETRY=true DO_NOT_TRACK=1
export STORAGE_DIR="${OWNBRAIN_STORAGE_DIR:-$repo/server/storage}" SERVER_PORT=3001 COLLECTOR_PORT=8888
export DATABASE_URL="${DATABASE_URL:-file:$STORAGE_DIR/anythingllm.db}"
export LLM_PROVIDER=generic-openai GENERIC_OPEN_AI_BASE_PATH=http://127.0.0.1:11434/v1 GENERIC_OPEN_AI_MODEL_PREF=qwen GENERIC_OPEN_AI_MODEL_TOKEN_LIMIT=4096 GENERIC_OPEN_AI_API_KEY=local
export EMBEDDING_ENGINE=generic-openai EMBEDDING_MODEL_PREF=minilm EMBEDDING_BASE_PATH=http://127.0.0.1:11435/v1 EMBEDDING_MODEL_MAX_CHUNK_LENGTH=450 VECTOR_DB=lancedb GENERIC_OPEN_AI_EMBEDDING_API_KEY=local
export DISABLE_SWAGGER_DOCS=true DISABLE_METRICS_ENDPOINT=true
export HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1
command -v node >/dev/null || { echo "Install Node.js 22 or 24."; exit 1; }
command -v llama-server >/dev/null || { echo "Install llama.cpp and put llama-server on PATH."; exit 1; }
for model in qwen minilm; do
  [ -r "$runtime/$model.gguf" ] || { echo "Missing $runtime/$model.gguf. See README.md."; exit 1; }
done
[ -r "$repo/server/public/_index.html" ] || { echo "Run ./setup-local.sh first."; exit 1; }
pids=""
cleanup(){ for pid in $pids; do kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT
trap 'exit 0' INT TERM
run_model(){
  local name="$1" port="$2"
  shift 2
  DYLD_LIBRARY_PATH="$runtime/bin${DYLD_LIBRARY_PATH:+:$DYLD_LIBRARY_PATH}" llama-server --offline --cors-origins http://127.0.0.1:3001 --host 127.0.0.1 --port "$port" -m "$runtime/$name.gguf" -a "$name" -t 4 -np 1 "$@" >"$runtime/$name.log" 2>&1 &
  pids="$pids $!"
}
run_model qwen 11434 -c 4096
run_model minilm 11435 --embedding --pooling mean -c 512 -ub 512
export NODE_OPTIONS="--require \"$repo/local-only.cjs\""
(cd collector && exec node index.js) >"$runtime/processor.log" 2>&1 &
pids="$pids $!"
(cd server && exec node index.js) >"$runtime/app.log" 2>&1 &
pids="$pids $!"
status=0
for i in {1..90}; do
  for pid in $pids; do kill -0 "$pid" || { tail "$runtime"/{processor,app,qwen,minilm}.log; exit 1; }; done
  if curl -fs http://127.0.0.1:11434/health >/dev/null && curl -fs http://127.0.0.1:11435/health >/dev/null && curl -fs http://127.0.0.1:3001/api/onboarding >/dev/null; then
    echo "Open http://127.0.0.1:3001 • Press Control-C here to stop."
    if [ -z "${NO_OPEN:-}" ]; then open http://127.0.0.1:3001; fi
    wait || status=$?
    exit "$status"
  fi
  sleep 1
done
echo "Startup failed. See $runtime/app.log"
exit 1
