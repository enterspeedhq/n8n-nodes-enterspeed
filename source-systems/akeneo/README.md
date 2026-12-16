# Akeneo PIM with a scheduled full export

A local source system for testing scheduled-export workflows: Akeneo PIM Community Edition
(v2026.5) with its demo catalogue, writing a **complete** product export as CSV on a schedule to an
SFTP folder that an n8n workflow can fetch from. It is a test system with Akeneo's sample data
only, never customer data.

The export is complete on purpose. A Context Graph artifact is a snapshot source's complete export,
so a product missing from it reads as deleted; an "updated since the last export" file would delete
everything else.

## Prerequisites

- Docker with Compose v2.
- On Windows, Git Bash for the scripts. The repo's `.gitattributes` keeps the files mounted into the
  containers LF even with `core.autocrlf=true`.
- About 3 GB of free RAM while it runs: MySQL, Elasticsearch (heap capped at 1 GB, `ES_HEAP`) and
  one PHP process per container.
- About 3 GB of disk for images (the PHP image is the largest) and 0.5 GB for the installed PIM.
- Free host ports 2222 (SFTP, on every interface so a Docker n8n can reach it; local test password)
  and 8080 (REST API, loopback only), or others set in `.env`.

## Use

```bash
cd source-systems/akeneo
cp .env.example .env        # optional: change the interval, ports or SFTP password
./scripts/up.sh             # start; the first start installs Akeneo, then waits for the first export
./scripts/export-now.sh     # one export now, outside the schedule
./scripts/product.sh rename <sku> "New name"   # change a product
./scripts/product.sh delete <sku>               # remove a product
./scripts/smoke.sh          # prove the schedule works (below)
./scripts/down.sh           # stop, keeping the data
```

The first start takes about 3 minutes once the images are pulled: Composer installs the PIM (about
30 seconds), the demo catalogue loads (about 2 minutes), and the first export runs (about 10
seconds). Later starts skip the install. `docker compose logs -f scheduler` shows the progress and
every export. To start over from an empty PIM, `docker compose down -v` removes the stack and its
volumes.

The PIM is headless: its web UI isn't built, because the front-end build alone needs several GB and
many minutes. Products are changed through the REST API (`scripts/product.sh`).

## The schedule

The `scheduler` container installs the PIM on its first start, runs an export straight away and
then one every `EXPORT_INTERVAL_MINUTES` (default 5). Akeneo CE has no scheduler of its own; the
loop runs Akeneo's own export job, `akeneo:batch:job enterspeed_full_product_export`, a
`csv_product_export` with no data filters: every product, enabled or not, complete or not, in any
category.

## Where the export appears

| Path on SFTP | What's there |
|---|---|
| `/data/outbox/products-<UTC time>-<rows>rows.csv` | Each completed export, e.g. `products-20261204T123645Z-1236rows.csv`: when the export started and how many products it wrote. Names sort by time; every file is complete, so only the newest matters. |
| `/data/processed/` | Empty, for the workflow to move fetched files into. |
| `/data/.staging/` | Exports being written. Never fetch from here. |

Akeneo writes each export into `/data/.staging`. Only a run that ends cleanly with a non-empty file
is moved into `/data/outbox`, in one rename, so a failed or half-written export never appears
there. Before the rename the export's rows are counted the way a CSV reader counts them (a quoted
cell can hold a line break) and the count goes into the name, so the file carries both facts a
Context Graph upload needs: *As Of* (the start time) and *Row Count*. A run that fails leaves the outbox as it was (its partial file, if any, stays in
`.staging`), and an export with no products at all is never published, since it would read as
every product deleted.

So a stack left running doesn't fill its volume, each export first removes all but the newest
`EXPORT_KEEP` (default 10) files from the outbox, and partial files over an hour old from
`.staging`.

Files are named by the time the export started. While the schedule runs, an `export-now` that
overlaps a scheduled export can finish first, so a workflow that uploads every file it finds should
take them in name order, or take only the newest.

### Reaching it from n8n

Use n8n's FTP node with the SFTP protocol:

| Setting | Value |
|---|---|
| Host | `host.docker.internal` from the repo's Docker n8n (its compose file maps it); `localhost` from an n8n on the host |
| Port | `2222` (`SFTP_PORT`) |
| User / password | `akeneo` / `akeneo-local` (`SFTP_USER`, `SFTP_PASSWORD`; local test values) |
| Folder | `/data/outbox` |

A scheduled workflow lists `/data/outbox`, stops when it is empty, downloads the newest file,
uploads it, and renames every file it saw into `/data/processed/` so the next run only sees new
exports. The repo's `Context-Graph-Scheduled-Export-SFTP.json` template does exactly that, reading
*As Of* and *Row Count* from the file name.

## What the export contains

CSV, UTF-8, comma-delimited, `"` quoting, one header row, one row per product: about 1,240 products
and 72 columns. Products are exported with the `ecommerce` channel and the `en_US` locale. Variant
products are rows of their own, with their product model's code in `parent` and its values filled
in.

| Columns | Meaning |
|---|---|
| `uuid` | Akeneo's product UUID, stable across renames of the SKU |
| `sku` | The product identifier |
| `categories` | Category codes, comma-separated in one cell |
| `enabled` | `1` or `0` |
| `family` | The family code |
| `parent` | The product model code for a variant product, else empty |
| `groups` | Group codes, comma-separated |
| `name`, `ean`, `brand`, `weight`, `weight-unit`, … | One column per attribute (non-localised, non-scoped) |
| `description-en_US-ecommerce`, `short_description-en_US-ecommerce` | Localised and scoped attributes: `<attribute>-<locale>-<channel>` |
| `meta_title-en_US`, `keywords-en_US`, … | Localised attributes: `<attribute>-<locale>` |
| `release_date-ecommerce` | Scoped attributes: `<attribute>-<channel>` |
| `price-EUR`, `price-USD` | Prices, one column per currency |

Media files aren't exported.

## Smoke check

`./scripts/smoke.sh` runs against a started stack and waits for the scheduler, not a hand-started
export:

1. An export that fails (a job that doesn't exist) leaves the outbox unchanged.
2. It renames one product and deletes another through the REST API, waits for the next scheduled
   export (up to one interval plus 3 minutes), and checks it is non-empty, has the expected header
   columns, has the row count its name says, has one product fewer, shows the new name and no
   longer has the deleted product.

It changes the demo catalogue each time it runs. For a quicker run, set
`EXPORT_INTERVAL_MINUTES=1` in `.env` and run `./scripts/up.sh` again first.
