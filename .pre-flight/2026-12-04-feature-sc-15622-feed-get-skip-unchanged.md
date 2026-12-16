# feature/sc-15622/feed-get-skip-unchanged — 2026-12-04

## Changed files

- `AGENTS.md`
- `ARCHITECTURE.md`
- `CHANGELOG.md`
- `README.md`
- `nodes/EnterspeedContextGraph/EnterspeedContextGraph.node.ts`
- `nodes/EnterspeedContextGraph/actions/feed/get.operation.ts`
- `nodes/EnterspeedContextGraph/actions/feed/index.ts`
- `nodes/EnterspeedContextGraph/actions/feed/markApplied.operation.ts`
- `nodes/EnterspeedContextGraph/actions/feed/shared.ts`
- `nodes/EnterspeedContextGraph/actions/router.ts`
- `tests/EnterspeedContextGraph.feed.test.ts`
- `tests/mocks.ts`

## Observations

Lint, build and tests pass from a clean worktree on Node 20, 22 and 24, and the scan job (build, community package scan, npm pack --dry-run) passes; e2e is CI only.

Smoke-tested against a dev server built from the SDK's master: first Get output both rows, Mark Applied recorded the sha256, the second Get output nothing and downloaded nothing, and after a product edit Get output the changed file again. The pinned e2e dev server (0.2.0-alpha.4) serves no feeds, so there is no e2e case yet.

Independent review: no must-fix; fixed the file request's byte error body, the byte-order mark wording and Mark Applied's default; noted sub-workflows in the README.
