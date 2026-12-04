#!/usr/bin/env bash
# Runs one complete export now, outside the schedule.
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose exec -T scheduler /opt/akeneo-export/export.sh
