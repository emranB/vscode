#!/usr/bin/env bash
set -euo pipefail
frontend=$(cd "$(dirname "$0")/../../.." && pwd -P)
backend="$(dirname "$frontend")/backend"
bin="$backend/packages/opencode/dist/@kilocode/cli-linux-x64/bin/kilo"
[[ -x "$bin" ]] || bash "$backend/scripts/Linux/ubuntu22.04/build.sh"
(cd "$backend" && bun install --frozen-lockfile)
(cd "$backend/packages/kilo-vscode" && bun run prepare:sdk && bun run typecheck && bun run bundle:production)
cd "$frontend"
pnpm install --frozen-lockfile
pnpm run gulp vscode-linux-x64-min
node scripts/stage-extension.mjs
