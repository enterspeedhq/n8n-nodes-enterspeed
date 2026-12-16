#!/bin/sh
# Serves the PIM's REST API once the scheduler has installed it. PHP's
# built-in server is enough for a local test system and saves a web server
# and an FPM container.
set -eu

until [ -f /srv/pim/var/enterspeed-installed ]; do
	sleep 5
done

cd /srv/pim
exec php -S 0.0.0.0:8080 -t public public/index.php
