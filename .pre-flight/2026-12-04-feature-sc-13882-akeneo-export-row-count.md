# feature/sc-13882/akeneo-export-row-count — 2026-12-04

## Changed files

- `source-systems/akeneo/README.md`
- `source-systems/akeneo/docker/export.sh`
- `source-systems/akeneo/scripts/smoke.sh`

## Observations

Independent review: no blockers. Fixed a non-numeric row count publishing a garbage name, blank lines counted as rows, and smoke.sh picking up old-format files. Smoke check passed at a 1-minute interval (1235 -> 1234 rows, named count matches the file).
