#!/usr/bin/env bash
# Stops the stack and keeps its data; ./scripts/up.sh starts it again where
# it left off.
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose stop
