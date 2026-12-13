#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
repo="$PWD"
export PUPPETEER_SKIP_DOWNLOAD=true CHECKPOINT_DISABLE=1
for component in server collector frontend; do
  (cd "$component" && yarn install --frozen-lockfile)
done
(cd frontend && VITE_API_BASE=/api yarn build)
mkdir -p server/public
cp -R frontend/dist/. server/public/
export STORAGE_DIR="${OWNBRAIN_STORAGE_DIR:-$repo/server/storage}"
mkdir -p "$STORAGE_DIR"
export DATABASE_URL="${DATABASE_URL:-file:$STORAGE_DIR/anythingllm.db}"
touch "${DATABASE_URL#file:}"
(cd server && node_modules/.bin/prisma generate && node_modules/.bin/prisma migrate deploy)
