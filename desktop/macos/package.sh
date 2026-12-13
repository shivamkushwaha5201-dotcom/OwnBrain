#!/usr/bin/env bash
set -euo pipefail
umask 022
repo="$(cd "$(dirname "$0")/../.." && pwd)"
runtime="${OWNBRAIN_BUILD_RUNTIME:-$repo/.local-runtime/bin}"
destination="${1:-$repo/.local-runtime/package}"
mkdir -p "$destination"
destination="$(cd "$destination" && pwd)"
stage="$destination/stage"
app="$stage/OwnBrain.app"
resources="$app/Contents/Resources"
[ "$(uname -m)" = arm64 ] || { echo "Run the packager on Apple Silicon."; exit 1; }
[ ! -e "$stage" ] || { echo "Choose an unused build directory."; exit 1; }
[ -f "$repo/server/public/_index.html" ] || { echo "Build the frontend first with setup-local.sh."; exit 1; }
for file in node llama-server; do
  test -x "$runtime/$file" || { echo "Missing arm64 executable $runtime/$file"; exit 1; }
done

mkdir -p "$app/Contents/MacOS" "$resources/bin" "$resources/licenses" "$destination/ModuleCache"
cp "$repo/desktop/macos/Info.plist" "$app/Contents/Info.plist"
swiftc -O -module-cache-path "$destination/ModuleCache" -target arm64-apple-macos26.0 -framework AppKit -framework WebKit \
  "$repo/desktop/macos/App.swift" -o "$app/Contents/MacOS/OwnBrain"
cp "$repo/desktop/macos/bootstrap.cjs" "$repo/local-only.cjs" "$resources/"
cp "$repo/frontend/public/ownbrain.png" "$resources/logo.png"
cp "$repo/LICENSE" "$repo/THIRD_PARTY_NOTICES.md" "$resources/licenses/"
for license in NODE-LICENSE LLAMA-LICENSE qwen-LICENSE minilm-LICENSE; do
  test -f "$runtime/../$license" || { echo "Missing notice: $runtime/../$license"; exit 1; }
  cp "$runtime/../$license" "$resources/licenses/$license"
done

cp "$runtime/node" "$runtime/llama-server" "$resources/bin/"
for library in "$runtime"/*.dylib; do cp -P "$library" "$resources/bin/"; done
# Replace build-machine rpaths with the directory containing the executable/libraries.
for binary in "$resources/bin/llama-server" "$resources/bin/"*.dylib; do
  [ ! -L "$binary" ] || continue
  while IFS= read -r rpath; do
    case "$rpath" in /*) install_name_tool -delete_rpath "$rpath" "$binary" ;; esac
  done < <(otool -l "$binary" | awk '/LC_RPATH/{getline; getline; print $2}')
  install_name_tool -add_rpath @loader_path "$binary"
  codesign --force --sign - "$binary"
done

for component in server collector; do
  mkdir -p "$resources/$component/node_modules"
  rsync -a --exclude='/.env*' --exclude=/node_modules --exclude=/storage --exclude=/hotdir \
    --exclude=/__tests__ --exclude='*.log' "$repo/$component/" "$resources/$component/"
  # Keep package license notices beside the bundled modules, and omit build-only tools.
  rsync -a --exclude=/flow-bin --exclude=/.yarn-integrity --exclude='*.log' \
    "$repo/$component/node_modules/" "$resources/$component/node_modules/"
done

iconset="$destination/OwnBrain.iconset"
mkdir -p "$iconset"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$resources/logo.png" --out "$iconset/icon_${size}x${size}.png" >/dev/null
  retina=$((size * 2))
  sips -z "$retina" "$retina" "$resources/logo.png" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
done
python3 - "$iconset" "$resources/OwnBrain.icns" <<'PYICON'
import struct
import sys
from pathlib import Path

folder = Path(sys.argv[1])
images = {
    b"icp4": "icon_16x16.png", b"icp5": "icon_32x32.png",
    b"ic07": "icon_128x128.png", b"ic08": "icon_256x256.png",
    b"ic09": "icon_512x512.png", b"ic10": "icon_512x512@2x.png",
}
chunks = []
for kind, filename in images.items():
    image = (folder / filename).read_bytes()
    chunks.append(struct.pack(">4sI", kind, len(image) + 8) + image)
body = b"".join(chunks)
Path(sys.argv[2]).write_bytes(struct.pack(">4sI", b"icns", len(body) + 8) + body)
PYICON
codesign --force --deep --sign "${OWNBRAIN_SIGN_IDENTITY:--}" "$app"
codesign --verify --deep --strict "$app"
ln -s /Applications "$stage/Applications"

# Refuse local data or model weights before making the image.
if find "$resources" \( -name '.env' -o -name '*.gguf' -o -name '*.sqlite' -o -name '*.db' -o -name 'ipc-*.pem' \) -print | grep -q .; then
  echo "Unexpected database, environment, key, or model file in the bundle."
  exit 1
fi
if [ "${OWNBRAIN_APP_ONLY:-0}" != 1 ]; then
  dmg="$destination/OwnBrain-v0.2.0-alpha-arm64.dmg"
  raw="$destination/OwnBrain-uncompressed.dmg"
  hdiutil makehybrid -hfs -hfs-volume-name OwnBrain -o "$raw" "$stage"
  hdiutil convert "$raw" -format UDZO -o "$dmg"
  hdiutil verify "$dmg"
fi
echo "$app"
