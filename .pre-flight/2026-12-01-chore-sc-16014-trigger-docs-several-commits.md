# chore/sc-16014/trigger-docs-several-commits — 2026-12-01

## Changed files

- `ARCHITECTURE.md`
- `README.md`

## Observations

The trigger turns every envelope entry into an item and never reads a commit id, so a delivery that covers several commits needs no code change; only the docs said nothing about it.

The contract text lives in semantic-graph#1236, still open. The README paragraph states only what its spec section says.
