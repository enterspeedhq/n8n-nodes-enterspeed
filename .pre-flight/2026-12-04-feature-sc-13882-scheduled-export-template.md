# feature/sc-13882/scheduled-export-template — 2026-12-04

## Changed files

- `.github/workflows/ci.yml`
- `.gitignore`
- `AGENTS.md`
- `CHANGELOG.md`
- `CONTRIBUTING.md`
- `README.md`
- `docker-compose.yml`
- `e2e/context-graph.mjs`
- `e2e/exports/pim/products.csv`
- `e2e/schema.mjs`
- `e2e/sftp/outbox/.gitkeep`
- `e2e/sftp/processed/.gitkeep`
- `scripts/setup.mjs`
- `workflows/templates/Context-Graph-Scheduled-Export-SFTP.json`

## Observations

Independent review: no blockers. Applied: AGENTS.md e2e paragraph names the e2e compose profile; the template's Setup note says to keep the interval longer than a drain and names every source-system node. Local: lint, build, scan, 512 tests green; the template ran in Docker n8n against the local Akeneo over SFTP and the dev-server (manual and scheduled run, failed upload, empty outbox) and against the e2e's stand-in SFTP server. The e2e script itself was not run locally (it deletes its temp files); CI runs it.
