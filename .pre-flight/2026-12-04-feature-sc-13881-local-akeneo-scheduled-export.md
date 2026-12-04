# feature/sc-13881/local-akeneo-scheduled-export — 2026-12-04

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

Docker and shell only; no TypeScript, so lint, build and the unit tests are unaffected (nothing under nodes/, credentials/ or tests/ changed, and npm pack ships only dist/).

Ran from empty volumes: ./scripts/up.sh installed Akeneo v2026.5 with the icecat demo catalogue and published the first export in 3m10s. ./scripts/smoke.sh passed three times (1-minute and 5-minute intervals): a failed export published nothing; after a rename and a delete through the REST API, the next scheduled export had the expected header, one product fewer, the new name and not the deleted product.

SFTP checked from the host and through the Docker bridge gateway (what host.docker.internal resolves to on Linux): list, download and rename into /data/processed work.

Independent review: no must-fix; fixed the API binding (loopback), unchecked credential parsing, empty-token error and the half-filled first-start case. Left: failed runs' partial files stay in .staging (documented), SKU not URL-encoded in the demo product script.
