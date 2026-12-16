#!/usr/bin/env bash
# Changes or removes a product in the PIM, to see it in the next export.
#   ./scripts/product.sh rename <sku> "<new name>"
#   ./scripts/product.sh delete <sku>
set -euo pipefail
# Git Bash on Windows rewrites an argument that starts with / into a Windows
# path; the container paths below must reach docker as written.
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

docker compose exec -T api /opt/akeneo-export/product.sh "$@"
