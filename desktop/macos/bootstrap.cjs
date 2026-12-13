const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const net = require("node:net");
const { createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");

process.umask(0o077);
const resources = __dirname;
const windows = process.platform === "win32";
const executable = (name) => path.join(bin, windows ? name + ".exe" : name);
const root = process.env.OWNBRAIN_DATA_DIR;
if (!root) throw new Error("OwnBrain needs a data directory.");
const runtime = path.join(root, "runtime");
const storage = path.join(runtime, "server", "storage");
const models = path.join(root, "models");
const logs = path.join(root, "logs");
const bin = path.join(resources, "bin");
const server = path.join(runtime, "server");
const collector = path.join(runtime, "collector");
const database = path.join(storage, "anythingllm.db");
const processes = new Set();
const abortSetup = new AbortController();
let stopping = false;

function status(message, progress) {
  console.log(JSON.stringify({ message, progress }));
}

function launch(binary, args, cwd, env, logName) {
  const log = fs.openSync(path.join(logs, logName), "a", 0o600);
  let child;
  try {
    child = spawn(binary, args, { cwd, env, windowsHide: true, stdio: ["ignore", log, log] });
  } finally {
    fs.closeSync(log);
  }
  processes.add(child);
  child.once("close", () => processes.delete(child));
  return child;
}

function stopChildren() {
  stopping = true;
  abortSetup.abort();
  if (windows) process.stdin.pause();
  for (const child of processes) child.kill("SIGTERM");
}
process.on("SIGTERM", stopChildren);
process.on("SIGINT", stopChildren);
if (windows) {
  // The Electron host closes this pipe on quit, including if it crashes.
  process.stdin.on("end", stopChildren);
  process.stdin.resume();
}
const handleParentExit = setInterval(() => {
  if (process.ppid === 1) stopChildren();
}, 1000);
handleParentExit.unref();

async function completed(child, name) {
  await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(name + " failed. See OwnBrain’s logs for details."));
    });
  });
}

async function ensurePortAvailable(port) {
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", (error) => reject(
      error.code === "EADDRINUSE"
        ? new Error(`Port ${port} is already in use. Quit other OwnBrain or local AI instances and try again.`)
        : error
    ));
    probe.listen(port, "127.0.0.1", () => probe.close(resolve));
  });
}

async function prepareRuntime() {
  // Replace app code on upgrade. SQLite, runtime settings, and user files remain in place.
  for (const [name, target] of [["server", server], ["collector", collector]]) {
    await fsp.mkdir(target, { recursive: true, mode: 0o700 });
    if (windows) {
      const protectedEntries = new Set([".env", "storage", "hotdir", "node_modules"]);
      const sourceRoot = path.join(resources, name);
      for (const entry of await fsp.readdir(target)) {
        if (!protectedEntries.has(entry))
          await fsp.rm(path.join(target, entry), { recursive: true, force: true });
      }
      for (const entry of await fsp.readdir(sourceRoot)) {
        if (!protectedEntries.has(entry))
          await fsp.cp(path.join(sourceRoot, entry), path.join(target, entry), { recursive: true });
      }
    } else {
      await completed(launch("/usr/bin/rsync", [
        "-a", "--delete", "--exclude=.env", "--exclude=storage",
        "--exclude=hotdir", "--exclude=node_modules",
        path.join(resources, name) + "/", target + "/",
      ], root, process.env, "prepare.log"), "Preparing " + name);
    }
    const link = path.join(target, "node_modules");
    const source = path.join(resources, name, "node_modules");
    // The bundle location may change when the user replaces or moves the app.
    await fsp.unlink(link).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    await fsp.symlink(source, link, windows ? "junction" : "dir");
  }
  await fsp.mkdir(path.join(collector, "hotdir"), { recursive: true });
  await fsp.mkdir(path.join(collector, "storage", "tmp"), { recursive: true });
  await fsp.mkdir(path.join(storage, "assets"), { recursive: true });
  for (const filename of ["anything-llm.png", "anything-llm-invert.png"]) {
    await fsp.copyFile(path.join(resources, "logo.png"), path.join(storage, "assets", filename));
  }
  await fsp.appendFile(database, "");
}

const artifacts = [
  ["Qwen chat model", "qwen2.5", "qwen.gguf", 986048512, "183715c435899236895da3869489cc30ac241476b4971a20285b1a462818a5b4"],
  ["MiniLM document model", "all-minilm", "minilm.gguf", 45949216, "797b70c4edf85907fe0a49eb85811256f65fa0f7bf52166b147fd16be2be4662"],
];

async function downloadModels() {
  let total = artifacts.reduce((sum, artifact) => sum + artifact[3], 0);
  let done = 0;
  for (const [label, slug, filename, bytes, digest] of artifacts) {
    const file = path.join(models, filename);
    const marker = file + ".verified";
    const verified = await fsp.readFile(marker, "utf8").catch(() => "");
    const previous = await fsp.stat(file).catch(() => null);
    if (verified === digest && previous?.size === bytes) {
      done += bytes;
      continue;
    }

    const base = process.env.OWNBRAIN_MODEL_ORIGIN || "https://registry.ollama.ai";
    const url = new URL(`/v2/library/${slug}/blobs/sha256:${digest}`, base);
    const signal = abortSetup.signal;
    status(`Downloading ${label}…`, done / total);
    const response = await fetch(url, { signal });
    if (!response.ok || !response.body)
      throw new Error(`Could not download the ${label}. Check your connection and try again.`);
    const tmp = file + ".download";
    let received = 0;
    let lastProgress = 0;
    const hash = createHash("sha256");
    const meter = new Transform({
      transform(chunk, encoding, callback) {
        received += chunk.length;
        if (received > bytes) return callback(new Error("The model download exceeded its expected size."));
        hash.update(chunk);
        if (Date.now() - lastProgress > 150) {
          lastProgress = Date.now();
          status(`Downloading ${label} · ${Math.floor(received / 1048576)} MB`, (done + received) / total);
        }
        callback(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(tmp, { mode: 0o600 }), { signal });
      if (received !== bytes || hash.digest("hex") !== digest)
        throw new Error(`The ${label} failed its integrity check. Try the download again.`);
      await fsp.rename(tmp, file);
      await fsp.writeFile(marker, digest, { mode: 0o600 });
    } finally {
      await fsp.rm(tmp, { force: true });
    }
    done += bytes;
  }
}

async function main() {
  await Promise.all([logs, models].map((dir) => fsp.mkdir(dir, { recursive: true, mode: 0o700 })));
  for (const port of [3001, 8888, 11434, 11435]) await ensurePortAvailable(port);
  await downloadModels();
  status("Preparing your private workspace…");
  await prepareRuntime();

  const node = executable("node");
  const env = {
    ...process.env,
    NODE_ENV: "production",
    NODE_OPTIONS: `--require "${path.join(resources, "local-only.cjs").replaceAll("\\", "/")}"`,
    XDG_CACHE_HOME: path.join(root, "cache"),
    CHECKPOINT_DISABLE: "1",
    PERSONAL_LOCAL: "true",
    DISABLE_TELEMETRY: "true",
    DO_NOT_TRACK: "1",
    DISABLE_SWAGGER_DOCS: "true",
    DISABLE_METRICS_ENDPOINT: "true",
    STORAGE_DIR: storage,
    DATABASE_URL: "file:" + database,
    SERVER_PORT: "3001",
    COLLECTOR_PORT: "8888",
    VECTOR_DB: "lancedb",
    LLM_PROVIDER: "generic-openai",
    GENERIC_OPEN_AI_BASE_PATH: "http://127.0.0.1:11434/v1",
    GENERIC_OPEN_AI_MODEL_PREF: "qwen",
    GENERIC_OPEN_AI_MODEL_TOKEN_LIMIT: "4096",
    GENERIC_OPEN_AI_API_KEY: "local",
    EMBEDDING_ENGINE: "generic-openai",
    EMBEDDING_MODEL_PREF: "minilm",
    EMBEDDING_BASE_PATH: "http://127.0.0.1:11435/v1",
    EMBEDDING_MODEL_MAX_CHUNK_LENGTH: "450",
    GENERIC_OPEN_AI_EMBEDDING_API_KEY: "local",
    HF_HUB_OFFLINE: "1",
    TRANSFORMERS_OFFLINE: "1",
  };
  delete env.ENABLE_HTTPS;
  await completed(launch(node, [path.join(resources, "server/node_modules/prisma/build/index.js"),
    "migrate", "deploy"], server, env, "migrations.log"), "Local database migration");

  function monitor(child, name) {
    child.once("error", (error) => {
      if (!stopping) fail(new Error(`${name} could not start: ${error.message}`));
    });
    child.once("close", () => {
      if (!stopping) fail(new Error(`${name} stopped. See OwnBrain’s logs for details.`));
    });
  }
  function llama(filename, port, alias, args) {
    monitor(launch(executable("llama-server"), [
      "--offline", "--cors-origins", "http://127.0.0.1:3001",
      "--host", "127.0.0.1", "--port", port, "-m", path.join(models, filename),
      "-a", alias, "-t", "4", "-np", "1", ...args,
    ], root, { ...env, DYLD_LIBRARY_PATH: bin }, alias + ".log"), alias);
  }
  status("Starting local AI…");
  llama("qwen.gguf", "11434", "qwen", ["-c", "4096"]);
  llama("minilm.gguf", "11435", "minilm", ["--embedding", "--pooling", "mean", "-c", "512", "-ub", "512"]);
  monitor(launch(node, ["index.js"], collector, env, "collector.log"), "Document processor");
  monitor(launch(node, ["index.js"], server, env, "server.log"), "Local backend");

  for (let attempt = 0; attempt < 150 && !stopping; attempt++) {
    const ready = await Promise.all([
      "http://127.0.0.1:11434/health", "http://127.0.0.1:11435/health",
      "http://127.0.0.1:3001/api/onboarding",
    ].map((url) => fetch(url, { signal: AbortSignal.timeout(800) }).then((r) => r.ok).catch(() => false)));
    if (ready.every(Boolean)) {
      console.log(JSON.stringify({ ready: true }));
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  if (!stopping) throw new Error("OwnBrain did not become ready. See the logs for details.");
}

function fail(error) {
  if (stopping) return;
  console.log(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
  stopChildren();
}
main().catch(fail);
