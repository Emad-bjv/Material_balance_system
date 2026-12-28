# Material Balance System

**English** · [فارسی](README.fa.md)　 |　 [Gallery](docs/gallery.md) · [Architecture & code](docs/architecture.md) · [Setup](#run-locally) · [Tests](#verify-the-implementation)

Reconcile warehouse issues with approved contractor work, investigate material variances and export Persian Excel reports.

![Django](https://img.shields.io/badge/Django-11563D?style=flat&logo=django&logoColor=white) ![React](https://img.shields.io/badge/React-17526A?style=flat&logo=react&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-335E84?style=flat&logo=postgresql&logoColor=white) ![Redis](https://img.shields.io/badge/Redis-AD302A?style=flat&logo=redis&logoColor=white) ![Celery](https://img.shields.io/badge/Celery-417327?style=flat&logo=celery&logoColor=white) ![Python](https://img.shields.io/badge/Python-326898?style=flat&logo=python&logoColor=white)

**Tour** · Full application running locally with a sample SQLite database.

## From receipt to report

### 01 · Where did the cable go?

![Warehouse reconciliation](docs/images/home.png)

A storekeeper receives 200 m of copper cable. The contractor takes 108 m. Two different questions follow. How much cable is still in the warehouse, and how much of the delivery is covered by approved work?

### 02 · Record the handover

![Record the handover](docs/images/warehouse.png)

The ledger stores a receipt and an issue. The issue ties the cable to the contractor and contract C-100. Editing that movement can affect both stock and the contractor report.

<details>
<summary>Correct a posted issue</summary>

An edit must undo the old movement before applying the new quantity. Moving an issue to another item touches two stock records. The [transaction model](balance/models.py) uses database locks. In [test_invalid_move_rolls_back](balance/test_reconciliation.py), an invalid move must leave the original issue intact. The local SQLite example demonstrates arithmetic. Evaluate concurrent writes on PostgreSQL.

</details>

### 03 · Check the physical stock

![Check the physical stock](docs/images/inventory.png)

Read the last row. The warehouse holds **92 m** after the issue. An approval changes the reconciliation figure while leaving this physical count alone.

### 04 · Identify the counterparty

![Identify the counterparty](docs/images/contractors.png)

Each of the six sample contractors has one issue. A contractor can work on multiple contracts, so the reconciliation key also includes material, contract number and subject.

### 05 · Prioritize exceptions

![Prioritize exceptions](docs/images/balance.png)

Compare the rows for copper pipe and copper cable. The pipe still needs approval. The cable already has a positive variance. A reviewer can filter these two queues independently.

<details>
<summary>What if approval is withdrawn?</summary>

[Signal handlers](balance/signals.py) call the [balance service](balance/services.py) after a change. An absent approval represents an unanswered question. Treating it as approved work of zero would turn every issued metre into an apparent surplus. See `test_approval_removed_returns_to_pending` in the [suite](balance/test_reconciliation.py).

</details>

### 06 · Trace the three metres

![Trace the three metres](docs/images/detail.png)

Expand row 5. The office approved 100 m. Five percent of **approved work** gives 5 m of permitted waste. That accounts for 105 m and leaves **3 m** for review. The generated Excel row for C-100 contains the same figures.

### 07 · Deliver the workbook

![Deliver the workbook](docs/images/ready.png)

The download manager now lists a completed job. The worker writes the workbook to private storage. The application checks access when the user requests the file.

<details>
<summary>Queue, progress and ownership</summary>

[The view](balance/views.py) creates an ExportTask with an owner before it enqueues the job. [The worker](balance/tasks.py) writes a private file and updates the job. If the final status update fails to claim the result, the worker cleans up the unused file. [DownloadContext](frontend/src/contexts/DownloadContext.jsx) can poll for progress if the socket drops. Use the same private storage for both processes.

</details>

## Architecture & technology

```mermaid
flowchart LR
  W[Warehouse] --> D[Django REST]
  O[Technical office] --> D
  D --> S[Signals and services]
  S --> B[(Balances)]
  B --> R[React table via REST]
  D --> Q[Redis queue]
  Q --> C[Celery]
  C --> P[Private workbook]
  C --> H[Channels]
  H --> R
```

| Layer | Responsibility | Source |
|---|---|---|
| **React · TanStack Query** | Fetch paginated rows by filter | [`frontend/src/hooks/apiHooks.js`](frontend/src/hooks/apiHooks.js) |
| **Django REST** | Authorize reports and submit jobs | [`balance/views.py`](balance/views.py) |
| **Django ORM** | Track inventory changes and decimal balances | [`balance/models.py`](balance/models.py) |
| **Redis · Celery** | Queue private report jobs | [`balance/tasks.py`](balance/tasks.py) |
| **Channels** | Send progress to the download manager | [`balance/consumers.py`](balance/consumers.py) |
| **openpyxl** | Write right-to-left worksheets | [`balance/services.py`](balance/services.py) |

<details>
<summary>Data model · selected relationships</summary>

```mermaid
erDiagram
  MATERIALITEM ||--o{ WAREHOUSETRANSACTION : moves
  CONTRACTOR o|--o{ WAREHOUSETRANSACTION : receives
  CONTRACTOR ||--o{ TECHNICALOFFICEAPPROVAL : claims
  MATERIALITEM ||--o{ TECHNICALOFFICEAPPROVAL : measures
  USER o|--o{ EXPORTTASK : requests
```

</details>

<details>
<summary>API routes and captured data</summary>

```text
GET /api/balance/global-rows/?search=کابل%20مسی&page_size=10
```

Selected fields from the first search result in the authenticated response (HTTP 200).

```json
{
  "contract_number": "C-100",
  "total_issued": 108.0,
  "approved_work": 100.0,
  "waste_pct": 5.0,
  "allowed_waste": 5.0,
  "balance": 3.0
}
```

</details>

<details>
<summary>Repository map</summary>

```text
balance/
  models.py      Stock and reconciliation
  signals.py     Change handlers
  services.py    Aggregation and workbooks
  tasks.py       Background jobs
config/          Django and Celery settings
frontend/src/    Dashboard and warehouse portal
```

</details>

<details>
<summary>Python · decimal rounding</summary>


```python
from decimal import Decimal, ROUND_HALF_UP
if approved_work is None:
    return Decimal('0.00'), None
waste_pct = Decimal(str(waste_percentage or '0.00')) / Decimal('100')
allowed_waste = (Decimal(str(approved_work)) * waste_pct).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
balance = (Decimal(str(total_issued)) - (Decimal(str(approved_work)) + allowed_waste)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
return allowed_waste, balance
```

</details>

## How reconciliation works

This prototype flags differences for review. A surplus alone does not establish why material remains unaccounted for.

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
