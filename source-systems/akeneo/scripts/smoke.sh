#!/usr/bin/env bash
# Proves the schedule works against a running stack (./scripts/up.sh first):
#   1. a failed export publishes nothing;
#   2. after one product is renamed and another deleted, the next scheduled
#      export (not one started by hand) is a non-empty CSV with the expected
#      header, shows the new name and no longer has the deleted product.
# Waits up to one export interval plus three minutes.
set -euo pipefail
# Git Bash on Windows rewrites an argument that starts with / into a Windows
# path; the container paths below must reach docker as written.
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

in_scheduler() { docker compose exec -T scheduler "$@"; }
newest() { in_scheduler sh -c 'ls /exports/outbox/products-*rows.csv 2>/dev/null | tail -n 1'; }
count() { in_scheduler sh -c 'ls /exports/outbox/products-*rows.csv 2>/dev/null | wc -l'; }
inspect() { in_scheduler php /opt/akeneo-export/inspect-export.php "$@"; }
fail() { echo "SMOKE FAIL: $*" >&2; exit 1; }

in_scheduler test -f /srv/pim/var/enterspeed-installed 2>/dev/null || fail "the stack isn't up; run ./scripts/up.sh first"

# The baseline is an export run now, by hand, so it matches the catalogue.
published=$(in_scheduler /opt/akeneo-export/export.sh) || fail "the baseline export failed"
baseline=$(sed -n 's/^export [0-9TZ]*: published //p' <<<"$published")
[ -n "$baseline" ] || fail "the baseline export published nothing: $published"
summary=$(inspect "$baseline" summary)
[[ $summary == rows=* ]] || fail "$baseline: $summary"
baseline_rows=${summary#rows=}
echo "baseline: ${baseline#/exports/} ($baseline_rows products)"

# 1. A failed export leaves nothing in the outbox. Checked by the run's own
# name, since the scheduler may publish a good export meanwhile.
if failed=$(in_scheduler env EXPORT_JOB=smoke_no_such_job /opt/akeneo-export/export.sh 2>&1); then
	fail "an export of a job that doesn't exist succeeded"
fi
run_id=$(sed -n 's/^export \([0-9TZ]*\): started$/\1/p' <<<"$failed")
[ -n "$run_id" ] || fail "the failed export printed no run id: $failed"
in_scheduler sh -c "! ls /exports/outbox/products-$run_id-*rows.csv" >/dev/null 2>&1 || fail "a failed export was published"
echo "ok: a failed export ($run_id) published nothing"

# 2. Change the catalogue, then wait for the scheduler's next export.
renamed=$(inspect "$baseline" pick 1)
deleted=$(inspect "$baseline" pick 2)
new_name="Smoke rename $(date -u +%Y%m%dT%H%M%SZ)"
./scripts/product.sh rename "$renamed" "$new_name"
./scripts/product.sh delete "$deleted"

changed_at=$(date -u +%Y%m%dT%H%M%SZ)

# Exports are named by the time they started, so the first one named after
# changed_at started after the change. Exports started by hand are out of the
# picture as long as nobody runs one meanwhile.
interval=$(in_scheduler printenv EXPORT_INTERVAL_MINUTES || echo 5)
deadline=$((SECONDS + interval * 60 + 180))
echo "waiting for the next scheduled export (up to $((interval + 3)) minutes)"
latest=
while :; do
	latest=$(newest)
	name=${latest##*/products-}
	[[ ${name%%-*} > $changed_at ]] && break
	[ $SECONDS -lt $deadline ] || fail "no scheduled export within $((interval + 3)) minutes"
	sleep 10
done

summary=$(inspect "$latest" summary)
[[ $summary == rows=* ]] || fail "${latest#/exports/}: $summary"
rows=${summary#rows=}
[ "$rows" -gt 0 ] || fail "${latest#/exports/} has no products"
named_rows=${latest##*-}
[ "${named_rows%rows.csv}" = "$rows" ] || fail "${latest#/exports/} names ${named_rows%rows.csv} rows but holds $rows"
[ "$rows" -eq $((baseline_rows - 1)) ] || fail "expected $((baseline_rows - 1)) products, got $rows"
[ "$(inspect "$latest" name "$renamed")" = "$new_name" ] || fail "$renamed doesn't have its new name"
[ "$(inspect "$latest" name "$deleted")" = "ABSENT" ] || fail "$deleted is still in the export"

echo "header: $(in_scheduler head -n 1 "$latest" | cut -c1-120)..."
echo "SMOKE PASS: ${latest#/exports/} has $rows products ($baseline_rows before; $renamed renamed, $deleted deleted)"
