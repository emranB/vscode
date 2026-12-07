#!/usr/bin/env bash
set -euo pipefail
frontend=$(cd "$(dirname "$0")/../../.." && pwd -P)
args=()
if [[ -n ${SOVEREIGN_AGENT_MODE:-} ]]; then
  args+=(--user-data-dir "${XDG_CONFIG_HOME:-$HOME/.config}/sovereign-$SOVEREIGN_AGENT_MODE")
fi
exec "$(dirname "$frontend")/VSCode-linux-x64/code-oss" "${args[@]}" "${1:-$PWD}"
