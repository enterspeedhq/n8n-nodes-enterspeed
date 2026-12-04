#!/bin/sh
# One complete product export. Akeneo writes into /exports/.staging; only a
# run that exits cleanly with a non-empty file is moved into /exports/outbox,
# in one rename, so a failed or half-written export never appears there.
# The published name carries the export's facts, so the file is all a reader
# needs: products-<UTC start time>-<rows>rows.csv, where <rows> is the number
# of products the export wrote (CSV records after the header).
set -eu

JOB=${EXPORT_JOB:-enterspeed_full_product_export}
RUN_ID=$(date -u +%Y%m%dT%H%M%SZ)
STAGING=/exports/.staging/products-$RUN_ID-$$.csv

cd /srv/pim

echo "export $RUN_ID: started"
if ! php -d memory_limit=2G bin/console akeneo:batch:job --no-log \
	-c "{\"storage\":{\"type\":\"local\",\"file_path\":\"$STAGING\"}}" "$JOB"; then
	echo "export $RUN_ID: failed; nothing published" >&2
	exit 1
fi

# Akeneo writes no file when there is nothing to export. An empty export would
# read downstream as every product deleted, so it is never published.
if [ ! -s "$STAGING" ]; then
	echo "export $RUN_ID: no file written; nothing published" >&2
	exit 1
fi

# The row count, read the way a CSV reader reads it: a quoted cell can hold a
# line break, so counting lines would overcount.
# A blank line (fgetcsv's [null]) isn't a row.
ROWS=$(php -d display_errors=stderr -r '$h = fopen($argv[1], "r"); fgetcsv($h, null, ",", "\"", ""); $n = 0; while (($r = fgetcsv($h, null, ",", "\"", "")) !== false) { if ($r !== [null]) { $n++; } } echo $n;' "$STAGING")
case $ROWS in
'' | *[!0-9]*)
	echo "export $RUN_ID: couldn't count the rows; nothing published" >&2
	exit 1
	;;
esac
if [ "$ROWS" -eq 0 ]; then
	echo "export $RUN_ID: no products in the file; nothing published" >&2
	exit 1
fi

TARGET=/exports/outbox/products-$RUN_ID-${ROWS}rows.csv
mv "$STAGING" "$TARGET"
echo "export $RUN_ID: published $TARGET"
