در ادامه یک بررسی فنی از کدهایی که به اشتراک گذاشته‌اید ارائه می‌کنم. مشکلات را بر اساس اولویت (امنیتی → معماری → کیفیت کد) دسته‌بندی کرده‌ام.

## 🔴 مشکلات امنیتی جدی (اولویت اول)

- **رمز عبور ادمین در ریپازیتوری**: در `.agents/AGENTS.md` رمز ادمین به صورت متن ساده کامیت شده بود. ✅ **رفع شد** — اکنون از متغیرهای محیطی `DJANGO_SUPERUSER_USERNAME` و `DJANGO_SUPERUSER_PASSWORD` خوانده می‌شود.
- **`CORS_ALLOW_ALL_ORIGINS = True`** بدون شرط `if DEBUG` قرار گرفته بود. ✅ **رفع شد** — اکنون فقط در `DEBUG=True` فعال است؛ در production از `CORS_ALLOWED_ORIGINS` (متغیر محیطی) خوانده می‌شود.
- **`SECRET_KEY`** یک مقدار پیش‌فرض insecure در کد دارد (`django-insecure-...`). محافظت مشابه SQLite (که جلوی اجرا در production بدون Postgres را می‌گیرد) برای نبود `SECRET_KEY` واقعی اعمال نشده.
- **پسورد ثابت روی فایل‌های اکسل**: پسورد محافظت شیت‌ها به صورت hardcoded در `services.py` بود. ✅ **رفع شد** — اکنون از `settings.EXCEL_SHEET_PASSWORD` (متغیر محیطی) خوانده می‌شود.
- **JWT در `localStorage`**: توکن‌ها در frontend در `localStorage` نگه‌داری می‌شوند (در معرض XSS)، و هیچ blacklist برای refresh token در logout پیاده نشده (`rest_framework_simplejwt.token_blacklist` نصب/فعال نیست)، پس توکن سرقت‌شده تا انقضا معتبر می‌ماند.
- **اعتماد کور به `X-Forwarded-For`**: در `AuditMixin._get_client_ip` اولین مقدار هدر XFF بدون بررسی reverse proxy معتبر گرفته می‌شد. ✅ **رفع شد** — اکنون آدرس `REMOTE_ADDR` با لیست سفید `TRUSTED_PROXIES` مطابقت داده می‌شود؛ در غیر این صورت از `REMOTE_ADDR` اصلی استفاده می‌شود.
- **اکشن‌های GET با side effect**: `download_global_balance` و `download_global_pdf` با متد **GET** یک `ExportTask` می‌سازند و یک تسک Celery اجرا می‌کنند. این نقض معناشناسی HTTP (idempotency) است؛ باید POST باشند.

## 🟠 معماری بک‌اند

- **`views.py` غول‌پیکر (~1000+ خط)**: منطق dashboard_charts (بیش از ۲۰۰ خط aggregation)، throttling دستی، تولید CSV streaming، همه در یک فایل view قرار دارند. باید به لایه service منتقل شوند (که از قبل `services.py` دارید ولی کم استفاده شده).
- **throttling دستی تکراری**: در حدود ۶ ویو، `DownloadReportThrottle().allow_request(...)` به صورت دستی صدا زده می‌شود، به جای استفاده idiomatic از `throttle_classes` روی view — تکرار کد و مستعد خطا.
- **کلاس‌های Permission ناهمگون**: `_IsAuthenticatedWithRole` یک base خوب است، اما `IsTechnicalOfficeOrWarehouse`، `CanDownloadBalanceReport`، `CanDownloadWarehouseReport`، `IsTechnicalReadOnlyOrAdmin` همگی همان چک‌های `is_authenticated`/`is_active`/`is_superuser` را کپی-پیست کرده‌اند به‌جای ارث‌بری مشترک.
- **منبع حقیقت موازنه (Balance) چندجایی**: فرمول موازنه (`total_issued - (approved + waste)`) در حداقل ۳ جا پیاده‌سازی شده: `services.py` (چند تابع)، `pdf_service.get_balance_pdf_response` (که به‌جای خواندن از جدول پیش‌محاسبه‌شده `GlobalMaterialBalance` دوباره از صفر محاسبه می‌کند). این یعنی خروجی PDF می‌تواند با خروجی اکسل/داشبورد متفاوت شود اگر یکی تغییر کند و دیگری نه.
- **مغایرت تست و پیاده‌سازی cache**: تست‌های `test_f1_dashboard.py` صراحتاً caching و invalidation برای `/api/dashboard/charts/` را چک می‌کنند، اما در `views.py`، تابع `dashboard_charts` هیچ فراخوانی `cache.get`/`cache.set` ندارد (فقط `dashboard_summary` این کار را می‌کند). یا تست‌ها fail می‌شوند یا caching گم شده.
- **فایل تصاویر به صورت Base64 در دیتابیس**: `bill_of_lading_image`/`exit_document_image` به صورت `TextField` Base64 ذخیره می‌شوند در حالی که MinIO/S3 پیکربندی‌شده در پروژه موجود است. این باعث حجیم شدن دیتابیس، backup کند و عدم امکان CDN می‌شود؛ باید `FileField` با storage backend موجود باشد.
- **منطق stock داخل `save()` مدل**: `WarehouseTransaction.save()` تراکنش اتمیک با `select_for_update` را داخل override متد `save` انجام می‌دهد. این یعنی `bulk_create` (که در `seed_db.py` و تست cache-invalidation صریحاً استفاده می‌شود) موجودی را آپدیت نمی‌کند و سیگنال‌ها هم اجرا نمی‌شوند — یک نقطه شکنندهٔ معماری که خودتان هم در تست به آن اشاره کرده‌اید.

## 🟡 مدل‌ها و دیتابیس

- **ترکیب تقویم شمسی/میلادی ناهمگون**: `WarehouseTransaction.date/created_at` از `django_jalali` استفاده می‌کنند، اما `AuditLog.timestamp` و `ExportTask.created_at` از `DateTimeField` استاندارد — کوئری/مرتب‌سازی cross-model را پیچیده می‌کند.
- **`Contractor` بدون کلید یکتای پایدار**: تطبیق پیمانکار در برخی کوئری‌ها (`get_global_material_balance_rows_data`) با `icontains` روی نام/نام‌خانوادگی تفکیک‌شده با space انجام می‌شود — با نام‌های مرکب یا اشتباه تایپی، false positive می‌دهد.
- عدم وجود migration برای `token_blacklist` یا هیچ الگوی revoke برای JWT.

## 🟢 فرانت‌اند (React)

- **کامپوننت‌های حجیم و چندمسئولیتی**: `DashboardOverview.jsx` (~1400 خط) شامل ۵ مودال مجزا (Excel/PDF/Inbound/Outbound/Approvals) در یک فایل است. باید هرکدام کامپوننت جدا شوند.
- **گروه‌بندی/فیلتر داده در کلاینت به‌جای سرور**: توابعی مثل `getGroupedInboundMaterials`, `getOutboundMaterialsLevel1` کل دیتاست را fetch کرده و در جاوااسکریپت گروه‌بندی می‌کنند — با دیتابیسی که طبق `seed_db.py` تا ۱ میلیون رکورد دارد، این الگو مقیاس‌پذیر نیست؛ باید aggregation در بک‌اند انجام شود.
- **نبود لایه data-fetching استاندارد** (React Query/SWR): همه fetch ها دستی با `useEffect`+`useState` نوشته شده‌اند، بدون caching/dedup/retry خودکار — کد تکراری زیاد در تمام صفحات.
- **بدون TypeScript**: با وجود `@types/react` در devDependencies، پروژه به‌طور کامل JS است؛ برای اپلیکیشن مالی/موجودی، type-safety ارزش بالایی دارد.
- **`index.css` تک‌فایل ~5000 خطی global**: بدون CSS Modules/scoping؛ ریسک تداخل specificity بالاست. همچنین بسیاری از کامپوننت‌ها (`DownloadManagerDropdown.jsx`) رنگ‌های hex ثابت (`#107c41`, `#e01e22`) دارند به‌جای استفاده از CSS variables موجود در design system.
- **نمایش خطای خام به کاربر**: در چند جا (`ContractorsManager.jsx`, `TransactionForm.jsx`) خطا با `JSON.stringify(err.response.data)` مستقیم به toast فرستاده می‌شود — تجربهٔ کاربری ضعیف و نشت جزئیات فنی.
- **race condition در refresh توکن**: در `api.js`، اگر چند درخواست همزمان 401 بگیرند، هرکدام مستقل `token/refresh/` را صدا می‌زنند؛ نیاز به صف/mutex برای یک‌بار refresh دارید.
- **توابع فرمت عدد تکراری**: حداقل ۵ تابع مجزا (`formatNum`, `toPersianDigits`, `formatPersianNumber`, `formatInputValue`, `formatInteger`) در فایل‌های مختلف کپی شده‌اند به‌جای یک util مشترک.
- **دسترسی‌پذیری (a11y)**: عناصر `div` با `onClick` به‌عنوان دکمه استفاده شده‌اند (`luxury-material-row`) بدون `role="button"`/`tabIndex`/کنترل کیبورد.
- **آیکون‌ها ناهمگون**: ترکیب SVG سفارشی + ایموجی (`📋`, `👷`) در کنار هم به‌جای یک icon set یکپارچه.
- **صفر تست فرانت‌اند**: بک‌اند مجموعه تست e2e بسیار غنی دارد، اما فرانت‌اند هیچ تست (Jest/RTL/Vitest) ندارد.

## ⚙️ DevOps و زیرساخت

- `docker-compose.yml` فقط سرویس‌های زیرساختی (db/redis/minio) را دارد، نه خود اپ Django/Celery/frontend — محیط dev کامل one-command نیست و Dockerfile هم ارائه نشده.
- فایل `.env.example` وجود ندارد؛ متغیرهای لازم (`SECRET_KEY`, `DATABASE_URL`, `MINIO_*`) مستند نیستند.
- هیچ ابزار lint/format برای پایتون (black/isort/ruff/flake8) پیکربندی نشده؛ فقط ESLint frontend وجود دارد (بدون Prettier).
- بدون CI/CD pipeline قابل مشاهده.
- نبود versioning در API (`/api/...` بدون `/v1/`) — برای تغییرات breaking در آینده مشکل‌ساز خواهد شد.
- بدون OpenAPI/Swagger schema (مثل drf-spectacular) برای مستندسازی خودکار API.

## 📝 نکات نوشتاری/استاندارد کدنویسی

- کامنت‌ها اکثراً فارسی، نام متغیرها انگلیسی — قابل قبول برای تیم فارسی‌زبان اما اگر قصد open-source/بین‌المللی شدن دارید، باید یکدست شود.
- سایز صفحه (page_size) پیش‌فرض در endpoint های مختلف ناهمگون است (برخی ۵۰، برخی متفاوت در frontend hardcode شده)، تجربه pagination را ناهماهنگ می‌کند.
- در `.agents/rules/main.md` یک دستورالعمل agent برای پاسخ‌دهی بسیار مختصر و بدون توضیح وجود دارد که مختص ابزارهای کدنویسی خودکار (مثل Claude Code) است، نه بخشی از استاندارد پروژه — پیشنهاد می‌کنم این را از استانداردهای واقعی کد جدا نگه دارید چون منبع دیگری (فایل خارجی) است، نه سند معماری رسمی.

---

اگر بخواهید می‌توانم روی هرکدام از این بخش‌ها (مثلاً فقط امنیت، یا فقط refactor کردن `views.py`/`DashboardOverview.jsx`) عمیق‌تر شوم و پلن اجرایی مشخص با نمونه کد بدهم.