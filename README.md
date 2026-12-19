# Material Balance System

An industrial materials reconciliation system for comparing warehouse issues with work approved by the technical office. It groups records by contractor, contract and material so reviewers can trace discrepancies back to the work that generated them.

**Project status** · Prototype under development

## How reconciliation works

The system calculates the permitted waste from the approved quantity, then subtracts both quantities from the total issued. It rounds the waste allowance and final balance to two decimal places using decimal arithmetic.

For example, 100 units of approved work with a 5% allowance account for 105 issued units. The same rule produces four distinct review outcomes.

| Issued | Approved | Allowed waste | Balance | Review outcome |
| ---: | ---: | ---: | ---: | :--- |
| 108 | 100 | 5 | +3 | Surplus |
| 105 | 100 | 5 | 0 | Balanced |
| 102 | 100 | 5 | −3 | Shortage |
| 102 | Pending | — | — | Awaiting approval |

A missing approval leaves the balance open. Treating it as zero would incorrectly classify the entire issued quantity as surplus.

## Code guide

| Component | Responsibility |
| --- | --- |
| [Balance models](balance/models.py) | Quantity calculations, rounding and stored balances |
| [Reporting services](balance/services.py) | Contractor reports and consolidated right-to-left Excel workbooks |
| [Text utilities](balance/utils.py) | Normalize Arabic and Persian character variants for matching |
| [Background tasks](balance/tasks.py) | Asynchronous processing with Celery |
| [End-to-end tests](balance/e2e_tests/) | Cross-component verification scenarios |

## Architecture

Django and Django REST Framework expose the application logic. PostgreSQL stores project records, Redis supports background processing, and Celery handles work outside the request cycle. The reporting layer uses openpyxl to build spreadsheets for Persian-language review.
