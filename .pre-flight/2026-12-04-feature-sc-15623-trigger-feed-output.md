# feature/sc-15623/trigger-feed-output — 2026-12-04

## Changed files

- `AGENTS.md`
- `ARCHITECTURE.md`
- `CHANGELOG.md`
- `README.md`
- `nodes/EnterspeedContextGraph/EnterspeedContextGraphTrigger.node.ts`
- `nodes/EnterspeedContextGraph/webhookTrigger/handler.ts`
- `nodes/EnterspeedContextGraph/webhookTrigger/properties.ts`
- `tests/EnterspeedContextGraphTrigger.node.test.ts`

## Observations

Independent context-isolated review: no must-fix findings. Two doc fixes applied (the redelivery note back on both versions in ARCHITECTURE; one wording for the feed hash).

CI steps run from a clean worktree in CI's order on Node 22: npm ci --ignore-scripts, lint, build, test (520 passed), scan, npm pack --dry-run. Node 20 and 24 and the e2e job: CI only.

Real n8n 2.27.4 in Docker with the built package: a version 2 trigger sent feed-published to Feed only and model-changed to Push only; an unknown type and a bad signature started nothing (401 for the latter); a version 1 trigger kept one output for both types.
