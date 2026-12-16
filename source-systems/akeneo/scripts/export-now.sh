#!/usr/bin/env bash
# Runs one complete export now, outside the schedule.
set -euo pipefail
# Git Bash on Windows rewrites an argument that starts with / into a Windows
# path; the container paths below must reach docker as written.
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

docker compose exec -T scheduler /opt/akeneo-export/export.sh
