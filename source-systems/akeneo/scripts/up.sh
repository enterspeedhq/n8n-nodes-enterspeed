#!/usr/bin/env bash
# Starts the stack. The first start installs Akeneo and its demo catalogue
# (about 3 minutes plus image pulls); then the first export is published.
set -euo pipefail
# Git Bash on Windows rewrites an argument that starts with / into a Windows
# path; the container paths below must reach docker as written.
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

docker compose up -d

echo "Waiting for the first export (the first start installs Akeneo; follow it with: docker compose logs -f scheduler)"
for _ in $(seq 1 180); do
	if docker compose exec -T scheduler sh -c 'ls /exports/outbox/*.csv' >/dev/null 2>&1; then
		break
	fi
	if [ "$(docker compose ps -q scheduler --status running)" = "" ]; then
		echo "The scheduler stopped; see: docker compose logs scheduler" >&2
		exit 1
	fi
	sleep 5
done

newest=$(docker compose exec -T scheduler sh -c 'ls /exports/outbox/*.csv 2>/dev/null | tail -n 1')
if [ -z "$newest" ]; then
	echo "No export after 15 minutes; see: docker compose logs scheduler" >&2
	exit 1
fi

set -a
# shellcheck disable=SC1091
[ -f .env ] && . ./.env
set +a
cat <<INFO
Ready. Newest export so far: ${newest#/exports/}
  SFTP: localhost:${SFTP_PORT:-2222} (from the repo's n8n container: host.docker.internal:${SFTP_PORT:-2222})
        user ${SFTP_USER:-akeneo}, password ${SFTP_PASSWORD:-akeneo-local}, exports in /data/outbox
  REST API: http://localhost:${AKENEO_API_PORT:-8080}/api/rest/v1
  A complete export every ${EXPORT_INTERVAL_MINUTES:-5} minute(s).
INFO
