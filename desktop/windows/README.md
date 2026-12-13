# OwnBrain for Windows x64

The Windows alpha packages the existing OwnBrain interface in an Electron window. Node.js, the document collector, the SQLite client, CPU llama.cpp, and their runtime dependencies ship with the installer. Setup is per user and creates a Start menu shortcut. Close OwnBrain before replacing or uninstalling it.

## Requirements and status

The x64 installer targets 64-bit Windows 10 22H2 and Windows 11 on Intel or AMD hardware. Allow 8 GB RAM and 8 GB free disk space. The first launch downloads and verifies roughly 1 GB of chat and embedding models. Afterward the supported local features work with those cached models. The app requires free loopback ports 3001, 8888, 11434 and 11435.

GitHub Actions runs the smoke test on a clean Windows Server x64 VM. Individual Windows 10 and Windows 11 desktop editions require separate testing. This alpha installer is unsigned. SmartScreen or organization policy may prevent launching it. Verify the SHA-256 digest on the official release page before opening any installer.

Runtime data lives in `%LOCALAPPDATA%\OwnBrain`. Upgrades and uninstall preserve that directory, including SQLite workspaces, chats, and approved memories. The installer contains no personal workspace files, credentials, or model weights.

## Build and tests

The Windows release workflow builds the x64 installer, then installs it and tests first launch, onboarding, local chat, Teacher Mode, new-thread recall, a restart with an unreachable model origin, and document retrieval. The source-only macOS launcher and the existing signed checksums for the macOS DMG are preserved. A release run copies the verified existing macOS DMG alongside the tested Windows installer.

OwnBrain is based on AnythingLLM by Mintplex Labs Inc. and contributors under the upstream MIT license. Electron and Chromium notices are in the Electron distribution. The installer includes the Node.js and llama.cpp notices and preserves redistributed npm dependency notices.
