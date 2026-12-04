#!/bin/sh
# Changes or removes one product through the PIM's REST API, as a user of the
# PIM would; the next export shows it.
#   product.sh rename <sku> <new name>
#   product.sh delete <sku>
set -eu

. /srv/pim/var/enterspeed-api.env
API=http://localhost:8080

TOKEN=$(curl -sf -u "$AKENEO_CLIENT_ID:$AKENEO_CLIENT_SECRET" \
	-H 'Content-Type: application/json' \
	-d '{"grant_type":"password","username":"admin","password":"admin"}' \
	"$API/api/oauth/v1/token" | php -r 'echo json_decode(stream_get_contents(STDIN), true)["access_token"] ?? "";') || true
if [ -z "$TOKEN" ]; then
	echo "no API token from $API/api/oauth/v1/token" >&2
	exit 1
fi

case "${1:-}" in
rename)
	SKU=$2 NAME=$3
	BODY=$(NAME="$NAME" php -r 'echo json_encode(["values" => ["name" => [["locale" => null, "scope" => null, "data" => getenv("NAME")]]]]);')
	STATUS=$(curl -s -o /tmp/product-response -w '%{http_code}' -X PATCH \
		-H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
		-d "$BODY" "$API/api/rest/v1/products/$SKU")
	;;
delete)
	SKU=$2
	STATUS=$(curl -s -o /tmp/product-response -w '%{http_code}' -X DELETE \
		-H "Authorization: Bearer $TOKEN" "$API/api/rest/v1/products/$SKU")
	;;
*)
	echo "usage: product.sh rename <sku> <new name> | product.sh delete <sku>" >&2
	exit 2
	;;
esac

case "$STATUS" in
2??) echo "$1 $SKU: HTTP $STATUS" ;;
*)
	echo "$1 $SKU: HTTP $STATUS $(cat /tmp/product-response)" >&2
	exit 1
	;;
esac
