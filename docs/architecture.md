# From warehouse to workbook · از انبار تا اکسل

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

### Trace contract C-100

1. Find the cable row in the [gallery](gallery.md). [Normalization](../balance/utils.py) handles inconsistent Persian letters. [Signals](../balance/signals.py) respond when a transaction or approval changes.
2. Check the [decimal calculation](../balance/models.py#L355). For 100 metres approved, 5% allows 5 metres. That leaves 108 − 100 − 5 = 3 metres. Remove the approval and the row returns to pending.
3. The [query hook](../frontend/src/hooks/apiHooks.js) requests `balance/global-rows/`. Expand the [table row](../frontend/src/components/GlobalBalanceTable.jsx) to inspect contract and material details before exporting.
4. [Services](../balance/services.py) build the workbooks. [Tasks](../balance/tasks.py) handle background processing. The [download context](../frontend/src/contexts/DownloadContext.jsx) tracks progress. Keep the worker and web server on the same private storage.

After [setup](../README.md#run-locally), run from the repository root with a dedicated test cache.

```sh
python manage.py test balance.test_reconciliation
```

In [the regression suite](../balance/test_reconciliation.py), compare `test_approval_removed_returns_to_pending` and `test_rounded_values_in_both_workbooks`. The first checks a state transition. The second checks the exported values in both workbooks.

### از کجا بررسی را شروع کنیم؟

در گالری ردیف کابل را باز کنید و شمارهٔ قرارداد را با مقدار پرت تطبیق دهید. با حذف تأیید، عدد ۳ باید جای خود را به وضعیت انتظار بدهد. تست اول همین تغییر را می‌سنجد و تست دوم مقدار گرد‌شده را در فایل‌های واقعی اکسل بررسی می‌کند. فرمان بالا از ریشهٔ پروژه با کش مجزای تست اجرا می‌شود.

[English](../README.md) · [فارسی](../README.fa.md)
