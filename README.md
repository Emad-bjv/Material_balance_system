# Material Balance System

A warehouse issues 108 units of material to a contractor. The technical office approves 100 units of work, with 5% allowed for waste. **How much of the delivery is still unaccounted for?**

I built this prototype to help reviewers trace differences between warehouse records and approved work. They can drill down by contractor, contract and material, then export a Persian Excel report for review.

**Stack** · Python, Django REST Framework, React, PostgreSQL, Celery, Redis and Django Channels

## How reconciliation works

The [balance calculation](balance/models.py#L348-L360) rounds the waste allowance to two decimal places before subtracting it from the issued quantity. Both steps use decimal arithmetic with half-up rounding.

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

## From a warehouse entry to a report

1. [Text normalization](balance/utils.py) standardizes Persian and Arabic letter variants and whitespace. For example, `كابل   مسي` becomes `کابل مسی`.
2. [Django signal handlers](balance/signals.py) react to changes in transactions and approvals. The [reporting service](balance/services.py) updates the corresponding balance and builds right-to-left Excel workbooks.
3. The [React balance table](frontend/src/components/GlobalBalanceTable.jsx) displays the results. For background exports, [Celery tasks](balance/tasks.py) send progress through a [WebSocket consumer](balance/consumers.py). The [download manager](frontend/src/contexts/DownloadContext.jsx) can fall back to polling.

## Verify the implementation

With Python dependencies from [requirements.txt](requirements.txt) installed in an isolated environment, configure local test settings using [.env.example](.env.example). Run these commands from the repository root.

```sh
python manage.py test balance.tests.NormalizerTests
python manage.py test balance.tests.BalanceMathTests
```

The [test guide](TEST_INFRA.md) covers cache invalidation, pagination, Excel exports and WebSocket updates. The [end-to-end suite](balance/e2e_tests/) exercises these features together and requires local services such as Redis.

For the [web client](frontend/package.json), run `npm ci` followed by `npm run dev` inside `frontend/`. The [Docker Compose file](docker-compose.yml) defines PostgreSQL, Redis and MinIO for local development.
