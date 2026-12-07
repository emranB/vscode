#!/usr/bin/env bash
set -euo pipefail
frontend=$(cd "$(dirname "$0")/../../.." && pwd -P)
exec "$(dirname "$frontend")/VSCode-linux-x64/code-oss" "${1:-$PWD}"
