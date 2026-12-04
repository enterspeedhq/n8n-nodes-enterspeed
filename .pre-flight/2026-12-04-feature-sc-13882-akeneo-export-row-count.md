# feature/sc-13882/akeneo-export-row-count — 2026-12-04

## Changed files

- `AGENTS.md`
- `source-systems/akeneo/.env.example`
- `source-systems/akeneo/README.md`
- `source-systems/akeneo/docker-compose.yml`
- `source-systems/akeneo/docker/api.sh`
- `source-systems/akeneo/docker/export.sh`
- `source-systems/akeneo/docker/inspect-export.php`
- `source-systems/akeneo/docker/install.sh`
- `source-systems/akeneo/docker/product.sh`
- `source-systems/akeneo/docker/scheduler.sh`
- `source-systems/akeneo/scripts/down.sh`
- `source-systems/akeneo/scripts/export-now.sh`
- `source-systems/akeneo/scripts/product.sh`
- `source-systems/akeneo/scripts/smoke.sh`
- `source-systems/akeneo/scripts/up.sh`

## Observations

Independent review: no blockers. Fixed a non-numeric row count publishing a garbage name, blank lines counted as rows, and smoke.sh picking up old-format files. Smoke check passed at a 1-minute interval (1235 -> 1234 rows, named count matches the file).
