#!/bin/sh
# Installs the PIM on first start, then runs a complete export straight away
# and every EXPORT_INTERVAL_MINUTES after that.
set -eu

/opt/akeneo-export/install.sh

INTERVAL_SECONDS=$((${EXPORT_INTERVAL_MINUTES:-5} * 60))
echo "scheduler: a complete export every ${EXPORT_INTERVAL_MINUTES:-5} minute(s)"

while true; do
	/opt/akeneo-export/export.sh || true
	sleep "$INTERVAL_SECONDS"
done
