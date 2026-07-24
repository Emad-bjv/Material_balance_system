import csv
from django.http import StreamingHttpResponse
from .models import GlobalMaterialBalance

class _Echo:
    """شیء کمکی برای csv.writer — متد write فقط مقدار را برمی‌گرداند."""
    def write(self, value):
        return value

def get_global_balance_csv_streaming_response():
    """
    خروجی CSV کامل موازنه کل کارگاه با StreamingHttpResponse.
    """
    UNIT_MAP = {
        'KG': 'کیلوگرم',
        'M': 'متر',
        'SQM': 'متر مربع',
        'PCS': 'عدد',
    }

    # هدرهای CSV
    CSV_HEADERS = [
        'پیمانکار', 'شماره قرارداد', 'موضوع قرارداد', 'رسته کاری',
        'نام کالا', 'سایز', 'جنس', 'ضخامت', 'واحد',
        'کل متریال تحویلی', 'مقدار کار تاییدشده', 'درصد پرتی (%)',
        'پرتی مجاز', 'موازنه (انحراف)', 'وضعیت نهایی',
    ]

    def csv_generator():
        """Generator یکایک ردیف‌ها را تولید و stream می‌کند."""
        # BOM برای UTF-8 (جهت نمایش صحیح فارسی در اکسل)
        yield '\ufeff'

        # نوشتن هدر
        pseudo_buffer = _Echo()
        writer = csv.writer(pseudo_buffer)
        yield writer.writerow(CSV_HEADERS)

        # خواندن داده‌ها با server-side cursor
        qs = GlobalMaterialBalance.objects.select_related(
            'contractor', 'material', 'material__work_category'
        ).order_by(
            'contractor__first_name', 'contractor__last_name',
            'material__name', 'contract_number', 'contract_subject'
        ).values(
            'contractor__first_name', 'contractor__last_name',
            'material__name', 'material__size', 'material__material_type',
            'material__thickness', 'material__unit', 'material__waste_percentage',
            'material__work_category__name',
            'contract_number', 'contract_subject',
            'total_issued', 'approved_work', 'allowed_waste',
            'balance', 'balance_label'
        ).iterator(chunk_size=5000)

        for row in qs:
            first_name = row['contractor__first_name'] or ''
            last_name = row['contractor__last_name'] or ''
            full_name = f"{first_name} {last_name}".strip() or "—"

            balance_val = row['balance']
            if balance_val is not None:
                balance_display = float(balance_val)
            else:
                balance_display = "در دست بررسی"

            csv_row = [
                full_name,
                row['contract_number'] or "—",
                row['contract_subject'] or "—",
                row['material__work_category__name'] or "—",
                row['material__name'],
                row['material__size'] or "—",
                row['material__material_type'] or "—",
                row['material__thickness'] or "—",
                UNIT_MAP.get(row['material__unit'], row['material__unit'] or "—"),
                float(row['total_issued']),
                float(row['approved_work']),
                float(row['material__waste_percentage'] or 0),
                float(row['allowed_waste']),
                balance_display,
                row['balance_label'],
            ]
            yield writer.writerow(csv_row)

    response = StreamingHttpResponse(csv_generator(), content_type='text/csv; charset=utf-8')
    response['Content-Disposition'] = 'attachment; filename="global_material_balance.csv"'
    return response
