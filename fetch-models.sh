#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p .local-runtime
download() {
  local model="$1" file="$2" digest="$3"
  curl --fail --location --retry 3 "https://registry.ollama.ai/v2/library/$model/blobs/sha256:$digest" -o ".local-runtime/$file.download"
  printf '%s  %s\n' "$digest" ".local-runtime/$file.download" | shasum -a 256 -c -
  mv ".local-runtime/$file.download" ".local-runtime/$file"
}
download qwen2.5 qwen.gguf 183715c435899236895da3869489cc30ac241476b4971a20285b1a462818a5b4
download all-minilm minilm.gguf 797b70c4edf85907fe0a49eb85811256f65fa0f7bf52166b147fd16be2be4662
