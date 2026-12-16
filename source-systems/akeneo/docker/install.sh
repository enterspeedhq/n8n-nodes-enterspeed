#!/bin/sh
# First-run install of Akeneo PIM CE with its demo catalogue. Runs in the
# scheduler container on every start and does nothing once installed.
set -eu

AKENEO_VERSION=v2026.5
CATALOG=vendor/akeneo/pim-community-dev/src/Akeneo/Platform/Bundle/InstallerBundle/Resources/fixtures/icecat_demo_dev
MARKER=/srv/pim/var/enterspeed-installed
CREDENTIALS=/srv/pim/var/enterspeed-api.env

cd /srv/pim

if [ -f "$MARKER" ]; then
	exit 0
fi

echo "install: Akeneo PIM CE $AKENEO_VERSION (first start only)"

if [ ! -f composer.json ] && [ -n "$(ls -A)" ]; then
	echo "install: /srv/pim is half filled by an interrupted first start; run 'docker compose down -v' and start again" >&2
	exit 1
elif [ ! -f composer.json ]; then
	php -d memory_limit=4G /usr/local/bin/composer create-project \
		--no-interaction --no-progress --no-dev \
		akeneo/pim-community-standard /srv/pim "$AKENEO_VERSION"
elif [ ! -f vendor/autoload.php ]; then
	# An earlier first start stopped half way through.
	php -d memory_limit=4G /usr/local/bin/composer install --no-interaction --no-progress --no-dev
fi

echo "install: database and the icecat demo catalogue"
php -d memory_limit=4G bin/console pim:installer:db --catalog "$CATALOG"

echo "install: full product export job"
# No data filters: every product, enabled or not, complete or not, in any
# category. A filtered or "updated since" export would read downstream as
# the other products having been deleted.
php bin/console akeneo:batch:create-job \
	'Akeneo CSV Connector' csv_product_export export enterspeed_full_product_export \
	'{"storage":{"type":"local","file_path":"/exports/.staging/products.csv"},"delimiter":",","enclosure":"\"","withHeader":true,"with_media":false,"with_uuid":true,"filters":{"data":[],"structure":{"scope":"ecommerce","locales":["en_US"]}}}' \
	'Enterspeed full product export'

echo "install: REST API client for the demo admin user"
php bin/console pim:oauth-server:create-client enterspeed-local | awk -F': ' '
	$1 == "client_id" { print "AKENEO_CLIENT_ID=" $2 }
	$1 == "secret" { print "AKENEO_CLIENT_SECRET=" $2 }
' > "$CREDENTIALS"
if ! grep -q '^AKENEO_CLIENT_SECRET=.' "$CREDENTIALS"; then
	echo "install: couldn't read the API client's id and secret" >&2
	exit 1
fi

mkdir -p /exports/.staging /exports/outbox /exports/processed

touch "$MARKER"
echo "install: done"
