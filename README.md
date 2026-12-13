# OwnBrain

![OwnBrain logo](frontend/public/ownbrain.png)

**Your AI. Your Knowledge. Your Control.**

Build and teach your own private AI. OwnBrain is a local-first open-source assistant built on AnythingLLM. It learns your preferences through a short setup conversation and uses knowledge you explicitly save.

## Features

- **Adaptive onboarding** asks follow-up questions and creates a workspace with personalized instructions.
- **Local chat** runs Qwen2.5 1.5B Instruct on your machine through llama.cpp.
- **Teacher Mode** saves facts from chat or from the Teach dialog. Saved Memories lets you review, edit, and delete them.
- **Persistent memory** keeps approved facts in SQLite and retrieves them in future threads.
- **Document knowledge** indexes uploaded files locally with MiniLM and LanceDB.

## Screenshots

![Adaptive onboarding with readable input fields](docs/onboarding.jpg)

![Teacher Mode showing a fictional saved fact](docs/teacher-mode.jpg)

## Install from source

The alpha has been tested on Apple Silicon macOS. Allow 8 GB RAM and 8 GB of free disk space for dependencies, models, and working data. Install Node.js 22.12+ or 24, Yarn Classic 1.22, Git, curl, and a current [llama.cpp build](https://github.com/ggml-org/llama.cpp/releases) with `llama-server` on PATH. On macOS, native Node dependencies may also require the Xcode Command Line Tools.

```bash
git clone https://github.com/shivamkushwaha5201-dotcom/OwnBrain.git
cd OwnBrain
./setup-local.sh
./fetch-models.sh
./start-local.command
```

The setup and model download require Internet access. Open [OwnBrain on this device](http://127.0.0.1:3001) if the launcher does not open a browser. Keep the terminal running. Press Control-C to stop. Once setup is complete, the supported local workflow runs offline. The launcher uses loopback ports 3001, 8888, 11434, and 11435.

To teach a fact, select **Save as memory** below your message. Use **Teach** to enter a note directly or **Saved Memories** to manage existing notes. To ground answers in a document, upload it and embed it in the workspace.

## Architecture

```mermaid
flowchart LR
    UI["React web app"] --> API["AnythingLLM Express server"]
    API --> DB["SQLite · workspaces, chats, memories"]
    API --> CHAT["llama.cpp · Qwen chat"]
    API --> EMB["llama.cpp · MiniLM embeddings"]
    API --> COL["Local document collector"]
    API --> VEC["LanceDB · document vectors"]
```

OwnBrain adds the adaptive quiz and explicit teaching and retrieval to AnythingLLM’s existing local model, chat, database, and document architecture. The local launcher disables telemetry, restricts Node TCP connections to loopback, and launches model serving in offline mode. Runtime files live in `server/storage` and `.local-runtime` by default.

## Alpha limitations

- Local data is stored on disk without app-level encryption. This setup is for a trusted, single-user device.
- Approved knowledge is retrieved at chat time. Model weights do not change.
- The small model can make mistakes, especially on open-ended questions. The app gives approved memories priority and supplies a bounded number of relevant notes to generated replies.
- The alpha focuses on browser chat, teaching, and local document retrieval. Upstream integrations may require their own external services.
- Loopback restrictions are application-level controls. Use OS network controls for system-wide isolation.

## License and credits

OwnBrain is distributed under the [upstream MIT license](LICENSE). [AnythingLLM](https://github.com/Mintplex-Labs/anything-llm), by Mintplex Labs Inc. and contributors, is the original foundation. Original copyrights and notices remain in the source. See [third-party notices](THIRD_PARTY_NOTICES.md) for the runtime and model licenses.

## Apple Silicon desktop app

Download the Apple Silicon DMG from [GitHub Releases](https://github.com/shivamkushwaha5201-dotcom/OwnBrain/releases). Open it, drag **OwnBrain** to **Applications**, then open OwnBrain from Applications. The desktop app requires macOS 26 or later, an Apple Silicon Mac, 8 GB of RAM, and about 8 GB of available disk space for the installer, app, and local models.

The first launch downloads and verifies about 1 GB of model weights. OwnBrain shows progress in its window. Once setup finishes, the supported local workflow runs offline. Your data stays in `~/Library/Application Support/OwnBrain`. Replace the app in Applications to upgrade. That directory contains your database, uploaded documents, and models, so keep it to retain them.

The public alpha uses ad-hoc signing. It has no Apple Developer ID signature or notarization ticket. macOS may block a quarantined copy on first launch. If you trust the downloaded release and your Mac permits it, try opening it once, then follow Apple’s instructions for [opening a non-notarized app](https://support.apple.com/en-us/102445) in System Settings → Privacy & Security. Managed Macs may prohibit this. Check the release checksum before opening.

The desktop build recipe and third-party runtime requirements are documented in [desktop/macos](desktop/macos/README.md).

## Windows x64 desktop alpha

See the [Windows setup guide](desktop/windows/README.md) for installer requirements, local AppData, validation status, and unsigned installer warnings. The Windows package uses the existing OwnBrain interface and local model pipeline.
