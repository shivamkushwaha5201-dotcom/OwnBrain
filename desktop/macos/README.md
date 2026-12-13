# OwnBrain for macOS

This native AppKit launcher displays OwnBrain’s existing interface in WKWebView. It starts the bundled Node.js backend, document collector, and two llama.cpp processes on loopback. App code is copied to an updateable runtime directory on launch. The installer excludes SQLite databases, model weights, local credentials, and user documents.

## Build an Apple Silicon installer

On macOS 26 or later, with Xcode Command Line Tools and Python 3 installed, build the web app and install server and collector dependencies with `./setup-local.sh`. Set `OWNBRAIN_BUILD_RUNTIME` to a directory containing arm64 Node.js 22, llama-server, and its arm64 dylibs. Build llama.cpp with CMake on Apple Silicon, with `GGML_METAL=OFF` for the tested CPU setup. Keep the Node.js, llama.cpp, Qwen2.5, and MiniLM license files in the parent directory, named `NODE-LICENSE`, `LLAMA-LICENSE`, `qwen-LICENSE`, and `minilm-LICENSE`. See [Third-party notices](../../THIRD_PARTY_NOTICES.md).

```bash
OWNBRAIN_BUILD_RUNTIME=/path/to/native/bin ./desktop/macos/package.sh /path/to/unused-build-folder
```

The script normalizes runtime library paths, builds the app icon, validates the app signature, and creates a disk image with an Applications shortcut. Set `OWNBRAIN_SIGN_IDENTITY` to use a dedicated signing identity. Developer ID distribution requires a hardened runtime, notarization and stapling as a separate release step. The default ad-hoc image supports local testing and community alpha distribution.

The first launch requires an internet connection to download the two models. The launcher verifies SHA-256 and size before moving either model into permanent storage. App upgrades apply existing Prisma migrations and retain user data in `~/Library/Application Support/OwnBrain`. Quit any conflicting listener on ports 3001, 8888, 11434, and 11435 before launching. The app menu opens local logs if startup fails.
