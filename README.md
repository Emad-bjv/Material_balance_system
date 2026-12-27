# Material Balance System

A warehouse issues 108 units of material to a contractor. The technical office approves 100 units of work, with 5% allowed for waste. **How much of the delivery is still unaccounted for?**

I built this prototype to help reviewers trace differences between warehouse records and approved work. They can drill down by contractor, contract and material, then export a Persian Excel report for review.

**Stack** · Python, Django REST Framework, React, PostgreSQL, Celery, Redis and Django Channels

## How reconciliation works

The [balance calculation](balance/models.py#L355) rounds the waste allowance to two decimal places before subtracting it from the issued quantity. Both steps use decimal arithmetic with half-up rounding.

```text
Allowed waste = approved work × waste percentage / 100
Balance       = issued quantity − approved work − allowed waste
```

The first row leaves three units to review. The rows below use synthetic quantities and a 5% waste allowance.

| Issued | Approved | Allowed waste | Balance | Review outcome |
| ---: | ---: | ---: | ---: | :--- |
| 108 | 100 | 5 | +3 | Surplus |
| 105 | 100 | 5 | 0 | Balanced |
| 102 | 100 | 5 | −3 | Shortage |
| 102 | Pending | — | — | Awaiting approval |

A missing approval leaves the balance open. Treating it as zero would incorrectly classify the entire issued quantity as surplus.

## Inventory corrections

When a transaction changes, the service reverses its previous effect and applies the replacement under database locks. A deletion that would leave negative stock is rejected. The [regression tests](balance/test_reconciliation.py) cover material changes, reversals, mixed blank contract fields and rounding in both Excel reports.

For existing installations, back up the database and compare stored stock with receipts minus issues before deployment. Run `python manage.py rebuild_global_balance` in a maintenance window to refresh derived reports. This command does not rewrite warehouse stock or the original transactions.

## From a warehouse entry to a report

1. [Text normalization](balance/utils.py) standardizes Persian and Arabic letter variants and whitespace. For example, `كابل   مسي` becomes `کابل مسی`.
2. [Django signal handlers](balance/signals.py) react to changes in transactions and approvals. The [reporting service](balance/services.py) updates the corresponding balance and builds right-to-left Excel workbooks.
3. The [React balance table](frontend/src/components/GlobalBalanceTable.jsx) displays the results. For background exports, [Celery tasks](balance/tasks.py) send progress through a [WebSocket consumer](balance/consumers.py). The [download manager](frontend/src/contexts/DownloadContext.jsx) can fall back to polling.

## Run locally

Use Python 3.12 or 3.13, Node.js 22 and Docker Compose v2. Start in a fresh checkout with a dedicated development database. The examples use a POSIX shell. On Windows, activate the environment with `.venv\Scripts\Activate.ps1` in PowerShell.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48)); print(secrets.token_urlsafe(24))"
```

Put the two generated values in `SECRET_KEY` and `EXCEL_SHEET_PASSWORD` respectively in [.env](.env.example). Keep the file private. The second setting protects worksheets against accidental edits.

Compose validates all service variables even when starting Redis alone. Generate separate URL-safe values for `POSTGRES_PASSWORD` and `MINIO_ROOT_PASSWORD` with the same command. Keep `ALLOW_DEMO_SEED=False` while setting up the app.

The development database defaults to SQLite. Start a dedicated Redis service for the cache, Channels and Celery. The [Compose file](docker-compose.yml) binds its ports to the local machine.

```sh
docker compose up -d redis
python manage.py check
python manage.py migrate
python manage.py setup_roles
python manage.py createsuperuser
python manage.py runserver
```

In a second terminal, activate the same Python environment and run `celery -A config worker -Q exports,celery --pool=solo --loglevel=info` for background exports. In a third terminal, run `npm ci` and `npm run dev` in [frontend/](frontend/package.json). Open [the local dashboard](http://localhost:3500) and sign in with the account you created.

### Optional services and existing deployments

- For PostgreSQL, choose a URL-safe `POSTGRES_PASSWORD`, set the matching `DATABASE_URL` and run `docker compose up -d db` before migrations. Production requires PostgreSQL, a dedicated secret key, explicit hosts and trusted frontend origins.
- For MinIO exports, set the root credentials before running `docker compose up -d minio`. Configure a dedicated bucket and access keys, then set `MINIO_ENDPOINT=http://127.0.0.1:19000`. A blank endpoint saves exports locally.
- For an existing installation, keep the original database URL, PostgreSQL credentials, storage bucket, volume identifiers and worksheet password. Check the mapped volumes and back up data before starting services. Point Django and Celery launchers at `config.settings`, `config.asgi:application`, `config.wsgi:application` and `celery -A config` as appropriate.

### Access and private exports

Warehouse staff record stock movements using existing catalog items. Technical staff maintain the catalog, contractors and approvals. Both roles can read inventory and download warehouse reports. Technical staff can create and manage their own balance exports. Administrators can review all jobs and the audit log.

Before upgrading, drain pending exports and stop old workers. Run `python manage.py migrate` to apply `0014_private_exports`, then restart the application and workers with the same storage configuration. Workers must consume the `exports` queue.

Keep `PRIVATE_EXPORT_ROOT` (default `private_exports/`) outside publicly served paths and share it between the web and worker processes. For MinIO, use a private bucket. Block direct public access to legacy `media/exports/` and `media/temp_exports/` paths at the serving layer. The migration does not move previous files or infer their owners. Only administrators can see ownerless job records. Regenerate older reports for authenticated downloads.

## Sample data

**The optional seed command clears six tables** including all approvals, warehouse transactions, balances, materials, work categories and contractors. It then generates about one million records. Use it only in a disposable development database. It requires `DEBUG=True`, `ALLOW_DEMO_SEED=True` and the explicit `--confirm-reset` flag on `python manage.py seed_db`. Keep the opt-in disabled for daily use.

## Verify the implementation

Use a dedicated test Redis instance because cache tests clear its contents. Run the following from the project root.

```sh
python manage.py test balance
```

The [test guide](TEST_INFRA.md) covers cache invalidation, pagination, Excel exports and WebSocket updates. The [end-to-end suite](balance/e2e_tests/) exercises these features together.
