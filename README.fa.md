<div dir="rtl" lang="fa">

# سیستم موازنهٔ مواد

[English](README.md) · **فارسی**　 |　 [گالری](docs/gallery.md) · [معماری و مسیر کد](docs/architecture.md) · [راه‌اندازی](#setup) · [آزمون‌ها](#tests)

این نمونهٔ نرم‌افزاری مقدار تحویل‌شده از انبار را با کار تأییدشدهٔ پیمانکار مقایسه می‌کند. می‌توانید اختلاف را تا سطح قرارداد و کالا پیگیری کنید و گزارش فارسی اکسل بگیرید.

![Django](https://img.shields.io/badge/Django-11563D?style=flat&logo=django&logoColor=white) ![React](https://img.shields.io/badge/React-17526A?style=flat&logo=react&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-335E84?style=flat&logo=postgresql&logoColor=white) ![Redis](https://img.shields.io/badge/Redis-AD302A?style=flat&logo=redis&logoColor=white) ![Celery](https://img.shields.io/badge/Celery-417327?style=flat&logo=celery&logoColor=white) ![Python](https://img.shields.io/badge/Python-326898?style=flat&logo=python&logoColor=white)

**گردش در برنامه** · تصاویر حاصل اجرای کامل برنامه با پایگاه دادهٔ محلی SQLite و دادهٔ نمونه‌اند.

## از رسید انبار تا گزارش

### 01 · داشبورد موازنه

![داشبورد موازنه](docs/images/home.png)

انبار ۲۰۰ متر کابل مسی دریافت می‌کند و ۱۰۸ متر به پیمانکار تحویل می‌دهد. حالا دو سؤال داریم. چه مقدار کابل در انبار مانده و چه مقدار از تحویل با کار تأییدشده قابل توضیح است؟

### 02 · ثبت تحویل

![ثبت تحویل](docs/images/warehouse.png)

در دفتر انبار یک ورود و یک خروج ثبت می‌شود. خروج، کابل را به گروه سپهر و قرارداد C-100 وصل می‌کند. اصلاح این رکورد هم موجودی و هم گزارش پیمانکار را تحت تأثیر قرار می‌دهد.

<details>
<summary>اصلاح خروج ثبت‌شده</summary>

هنگام اصلاح، ابتدا اثر قبلی برگشت می‌خورد و سپس مقدار تازه اعمال می‌شود. انتقال خروج به کالایی دیگر روی دو موجودی اثر می‌گذارد. [مدل تراکنش](balance/models.py) از قفل پایگاه داده استفاده می‌کند. [تست بازگشت عملیات](balance/test_reconciliation.py) بررسی می‌کند که انتقال نامعتبر رکورد قبلی را سالم بگذارد. نمونهٔ SQLite محاسبات را نشان می‌دهد. رفتار هم‌زمان را باید در PostgreSQL سنجید.

</details>

### 03 · کنترل موجودی انبار

![کنترل موجودی انبار](docs/images/inventory.png)

ردیف آخر را ببینید. پس از خروج، **۹۲ متر** کابل در انبار باقی مانده است. ثبت تأییدیه نتیجهٔ موازنه را عوض می‌کند و تغییری در این موجودی نمی‌دهد.

### 04 · تشخیص طرف قرارداد

![تشخیص طرف قرارداد](docs/images/contractors.png)

هر یک از شش پیمانکار نمونه یک خروج دارد. یک پیمانکار می‌تواند چند قرارداد داشته باشد. به همین دلیل کالا، شماره و موضوع قرارداد نیز در کلید موازنه نقش دارند.

### 05 · اولویت‌بندی اختلاف‌ها

![اولویت‌بندی اختلاف‌ها](docs/images/balance.png)

لولهٔ مسی هنوز تأییدیه ندارد. کابل مسی با وجود تأیید، اختلاف مثبت دارد. فیلتر وضعیت کمک می‌کند پیگیری تأییدیه‌های معوق از بررسی اختلاف‌های قطعی جدا بماند.

<details>
<summary>اگر تأییدیه حذف شود چه اتفاقی می‌افتد؟</summary>

پس از تغییر، [سیگنال‌ها](balance/signals.py) محاسبه را به [سرویس موازنه](balance/services.py) می‌سپارند. صفر گذاشتن به‌جای تأییدیهٔ حذف‌شده، تمام تحویل را مازاد نشان می‌دهد. در [آزمون‌ها](balance/test_reconciliation.py) تابع `test_approval_removed_returns_to_pending` بازگشت به وضعیت انتظار را کنترل می‌کند.

</details>

### 06 · ردیابی سه متر مازاد

![ردیابی سه متر مازاد](docs/images/detail.png)

ردیف پنجم را باز کنید. دفتر فنی ۱۰۰ متر را تأیید کرده است. مبنای پرت ۵ درصدی، **کار تأییدشده** است. با احتساب ۵ متر پرت، ۱۰۵ متر توضیح داده می‌شود و **۳ متر** برای بررسی می‌ماند. همین مقادیر در ردیف قرارداد C-100 در اکسل ثبت شدند.

### 07 · تحویل فایل اکسل

![تحویل فایل اکسل](docs/images/ready.png)

مدیر دانلود پایان پردازش را نشان می‌دهد. پردازشگر فایل را در فضای خصوصی ذخیره می‌کند. هنگام درخواست فایل، برنامه مجوز کاربر را بررسی می‌کند.

<details>
<summary>صف، پیشرفت و مالکیت</summary>

[نمای درخواست](balance/views.py) پیش از ارسال به صف، مالک را روی ExportTask ثبت می‌کند. [پردازشگر](balance/tasks.py) فایل خصوصی را می‌نویسد و وضعیت را تغییر می‌دهد. اگر نتیجه هنگام به‌روزرسانی نهایی پذیرفته نشود، فایل اضافی پاک می‌شود. [مدیر دانلود](frontend/src/contexts/DownloadContext.jsx) در صورت قطع ارتباط می‌تواند وضعیت را دوره‌ای بپرسد. وب و پردازشگر باید فضای ذخیرهٔ مشترک داشته باشند.

</details>

## معماری و فناوری‌ها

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

| لایه | مسئولیت | کد |
|---|---|---|
| **React · TanStack Query** | دریافت صفحات گزارش با فیلتر | [`frontend/src/hooks/apiHooks.js`](frontend/src/hooks/apiHooks.js) |
| **Django REST** | کنترل مجوز و ثبت درخواست | [`balance/views.py`](balance/views.py) |
| **Django ORM** | ثبت گردش انبار و محاسبهٔ ده‌دهی | [`balance/models.py`](balance/models.py) |
| **Redis · Celery** | صف پردازش گزارش خصوصی | [`balance/tasks.py`](balance/tasks.py) |
| **Channels** | ارسال پیشرفت به مدیر دانلود | [`balance/consumers.py`](balance/consumers.py) |
| **openpyxl** | ساخت برگه‌های راست‌به‌چپ | [`balance/services.py`](balance/services.py) |

<details>
<summary>مدل داده و روابط اصلی</summary>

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
<summary>مسیرهای API و دادهٔ دریافت‌شده</summary>

```text
GET /api/balance/global-rows/?search=کابل%20مسی&page_size=10
```

فیلدهای منتخب اولین نتیجهٔ جست‌وجو در پاسخ کاربر واردشده با کد ۲۰۰.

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
<summary>ساختار مخزن</summary>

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
<summary>پایتون · گرد کردن مقادیر</summary>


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

## سه متر اختلاف از کجا می‌آید؟

کار تأییدشده ۱۰۰ متر است. با نرخ ۵ درصد، ۵ متر پرت مجاز داریم. از ۱۰۸ متر تحویلی، ۱۰۵ متر توضیح داده شده و ۳ متر برای بررسی باقی می‌ماند. این عدد به‌تنهایی علت اختلاف را مشخص نمی‌کند.

| تحویل | تأیید | پرت مجاز | موازنه | وضعیت |
| ---: | ---: | ---: | ---: | --- |
| ۱۰۸ | ۱۰۰ | ۵ | ۳+ | مازاد |
| ۱۰۵ | ۱۰۰ | ۵ | ۰ | متعادل |
| ۱۰۲ | ۱۰۰ | ۵ | ۳− | کسری |
| ۱۰۲ | ثبت نشده | — | — | در انتظار تأیید |

[محاسبهٔ موازنه](balance/models.py#L355) ابتدا پرت مجاز را از ضرب مقدار تأییدشده در درصد پرت و تقسیم بر صد به دست می‌آورد. سپس کار و پرت را از تحویل کم می‌کند. هر دو مرحله از محاسبات ده‌دهی و گرد کردن تا دو رقم اعشار با قاعدهٔ نیم به بالا استفاده می‌کنند. جایگزینی تأیید ثبت‌نشده با صفر، تمام تحویل را اشتباه مازاد نشان می‌دهد.

## از انبار تا گزارش

۱. [یکسان‌سازی متن](balance/utils.py) تفاوت حروف و فاصله‌ها را برطرف می‌کند. برای نمونه «كابل   مسي» به «کابل مسی» تبدیل می‌شود.

۲. [سیگنال‌ها](balance/signals.py) تغییر تحویل یا تأیید را به [سرویس گزارش](balance/services.py) می‌رسانند. هنگام اصلاح تراکنش، اثر قبلی زیر قفل پایگاه داده برگردانده و مقدار جدید اعمال می‌شود. حذفی که موجودی را منفی کند رد می‌شود.

۳. در [جدول موازنه](frontend/src/components/GlobalBalanceTable.jsx) ردیف پیمانکار را باز کنید. [پردازش پس‌زمینه](balance/tasks.py) پیشرفت اکسل را از طریق [وب‌سوکت](balance/consumers.py) اعلام می‌کند. [مدیر دانلود](frontend/src/contexts/DownloadContext.jsx) می‌تواند وضعیت را دوره‌ای هم بپرسد.

<a id="setup"></a>

## راه‌اندازی

با Python 3.12 یا 3.13، نسخهٔ ۲۲ از Node.js و Docker Compose v2 در یک نسخهٔ تازه و پایگاه دادهٔ جدا شروع کنید. دستورات برای POSIX هستند. در پاورشل محیط را با `.venv\Scripts\Activate.ps1` فعال کنید.

</div>

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48)); print(secrets.token_urlsafe(24))"
```

<div dir="rtl">

دو مقدار تولیدشده را به‌ترتیب در `SECRET_KEY` و `EXCEL_SHEET_PASSWORD` در [فایل تنظیمات محلی](.env.example) بگذارید. دومی از ویرایش تصادفی برگه محافظت می‌کند. فایل را خصوصی نگه دارید. برای `POSTGRES_PASSWORD` و `MINIO_ROOT_PASSWORD` هم مقادیر مستقل تولید کنید چون Compose همهٔ متغیرها را بررسی می‌کند. مقدار `ALLOW_DEMO_SEED=False` بماند. پیش‌فرض توسعه SQLite است. برای کش، پیام‌ها و صف از Redis مجزا استفاده کنید.

</div>

```sh
docker compose up -d redis
python manage.py check
python manage.py migrate
python manage.py setup_roles
python manage.py createsuperuser
python manage.py runserver
```

<div dir="rtl">

در ترمینال دوم در همان محیط، `celery -A config worker -Q exports,celery --pool=solo --loglevel=info` را اجرا کنید. در ترمینال سوم از [پوشهٔ وب](frontend/package.json) ابتدا `npm ci` و بعد `npm run dev` را اجرا کنید و وارد [داشبورد](http://localhost:3500) شوید.

## دسترسی و نگهداری

- انباردار با کالاهای موجود تراکنش ثبت می‌کند. دفتر فنی فهرست کالا، پیمانکار و تأییدها را مدیریت می‌کند. هر دو موجودی و گزارش انبار را می‌بینند. دفتر فنی خروجی موازنهٔ خودش را مدیریت می‌کند. مدیر به همهٔ درخواست‌ها و سوابق دسترسی دارد.
- برای PostgreSQL پیش از مهاجرت، رمز و `DATABASE_URL` را هماهنگ و `docker compose up -d db` را اجرا کنید. محیط عملیاتی به PostgreSQL، کلید اختصاصی، میزبان‌ها و مبدأهای معتبر نیاز دارد.
- برای MinIO پس از تنظیم مشخصات مدیر، `docker compose up -d minio` را اجرا و مخزن خصوصی و کلیدهای مجزا تعریف کنید. مقدار محلی `MINIO_ENDPOINT=http://127.0.0.1:19000` است. مقدار خالی یعنی ذخیره روی دیسک.
- پیش از ارتقا، از داده‌ها پشتیبان بگیرید و اتصال‌ها، دیسک‌ها، رمزها و مخزن ذخیره را حفظ کنید. موجودی را با ورود منهای خروج تطبیق دهید. فرمان `python manage.py rebuild_global_balance` را در زمان نگهداری برای بازسازی گزارش‌ها اجرا کنید. موجودی و اصل تراکنش‌ها تغییر نمی‌کنند.
- پیش از مهاجرت `0014_private_exports` صف را تخلیه و پردازشگرها را متوقف کنید. بعد از `python manage.py migrate` سرویس‌ها را با تنظیمات ذخیره‌سازی یکسان و صف `exports` بالا بیاورید. مسیر `PRIVATE_EXPORT_ROOT` باید مشترک و خارج از دسترسی عمومی باشد. دسترسی مستقیم به `media/exports/` و `media/temp_exports/` را ببندید. مهاجرت فایل‌های قبلی را منتقل یا مالک را تعیین نمی‌کند. فقط مدیر رکوردهای بدون مالک را می‌بیند. گزارش‌های قدیمی را دوباره بسازید.

**هشدار دادهٔ نمونه** — فرمان اختیاری `seed_db` شش جدول تأییدها، تراکنش‌ها، موازنه‌ها، کالاها، رسته‌ها و پیمانکاران را پاک و حدود یک میلیون رکورد ایجاد می‌کند. فقط در پایگاه دورریختنی با `DEBUG=True`، `ALLOW_DEMO_SEED=True` و پرچم `--confirm-reset` استفاده شود.

<a id="tests"></a>

## آزمون‌ها

از ریشهٔ پروژه `python manage.py test balance` را اجرا کنید. تست‌ها کش را خالی می‌کنند، پس Redis مخصوص تست لازم است. [تست‌های موازنه](balance/test_reconciliation.py) اصلاح تراکنش، قرارداد خالی و گرد کردن هر دو گزارش اکسل را بررسی می‌کنند. [راهنمای تست](TEST_INFRA.md) و [تست‌های سرتاسری](balance/e2e_tests/) جزئیات بیشتری دارند.

</div>
