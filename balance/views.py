"""
views.py - ویوهای DRF برای سیستم بالانس متریال
=========================================================
"""

from rest_framework import viewsets, status
from rest_framework.decorators import api_view, permission_classes, action, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from django.db import transaction
from django.db.models import Count, Sum

from .models import (
    Contractor,
    WorkCategory,
    MaterialItem,
    WarehouseTransaction,
    TechnicalOfficeApproval,
    AuditLog,
)
from .serializers import (
    ContractorSerializer,
    WorkCategorySerializer,
    MaterialItemSerializer,
    WarehouseTransactionSerializer,
    WarehouseTransactionListSerializer,
    TechnicalOfficeApprovalSerializer,
    AuditLogSerializer,
)
from .permissions import (
    IsTechnicalOffice,
    IsWarehouseKeeper,
    IsTechnicalOfficeOrWarehouse,
    CanDownloadBalanceReport,
    IsTechnicalReadOnlyOrAdmin,
    CanDownloadWarehouseReport,
)
from .services import (
    get_balance_excel_response, 
    get_global_balance_excel_response,
    get_contractors_balance_summary,
    get_warehouse_inventory_excel_response,
    get_contractors_excel_response,
    get_approvals_excel_response,
    get_dashboard_charts_data,
    get_contractor_queryset,
    get_work_category_queryset,
    get_technical_approval_summary_data,
    get_dashboard_summary_data,
    get_live_material_inventory_data,
    get_global_material_inventory_queryset,
    get_inbound_summary_queryset,
    get_inbound_details_queryset,
    get_live_contractor_material_received_data,
    get_system_notifications_data,
    get_contractor_outbound_summary_data,
    get_technical_approval_summary_details_data,
)
from .csv_service import get_global_balance_csv_streaming_response
from .pdf_service import get_balance_pdf_response


# ─────────────────────────────────────────────────────────────────────────────
# Rate Limiter اختصاصی برای دانلود گزارش (حداکثر ۱۰ بار در ساعت)
# ─────────────────────────────────────────────────────────────────────────────
class DownloadReportThrottle(UserRateThrottle):
    scope = 'download'


from rest_framework.pagination import PageNumberPagination

class StandardResultsSetPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = 'page_size'
    max_page_size = 1000


# ─────────────────────────────────────────────────────────────────────────────
# AuditMixin: ثبت خودکار لاگ تغییرات
# ─────────────────────────────────────────────────────────────────────────────
class AuditMixin:
    """
    Mixin برای ثبت خودکار لاگ تغییرات در عملیات Create, Update, Delete.
    این Mixin را به ViewSet‌هایی که نیاز به Audit Trail دارند اضافه کنید.
    """

    def _get_client_ip(self, request):
        """استخراج آدرس IP واقعی کاربر با بررسی اعتبار پراکسی معکوس"""
        from django.conf import settings
        
        remote_addr = request.META.get('REMOTE_ADDR')
        trusted_proxies = getattr(settings, 'TRUSTED_PROXIES', ['127.0.0.1', '::1'])
        
        if remote_addr in trusted_proxies:
            x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
            if x_forwarded:
                # اولین مقدار در هدر XFF آی‌پی واقعی کلاینت اصلی است
                return x_forwarded.split(',')[0].strip()
        
        return remote_addr

    def _get_model_name(self):
        """نام فارسی مدل"""
        model = self.get_queryset().model
        return model._meta.verbose_name or model.__name__

    def _serialize_instance(self, instance):
        """تبدیل فیلدهای مهم یک instance به dict برای ذخیره در لاگ"""
        data = {}
        for field in instance._meta.fields:
            val = getattr(instance, field.name, None)
            if val is not None:
                data[field.verbose_name or field.name] = str(val)
        return data

    def perform_create(self, serializer):
        with transaction.atomic():
            super().perform_create(serializer)
            instance = serializer.instance
            AuditLog.objects.create(
                user=self.request.user if self.request.user.is_authenticated else None,
                action='CREATE',
                model_name=self._get_model_name(),
                object_id=instance.pk,
                object_repr=str(instance)[:300],
                changes={'created': self._serialize_instance(instance)},
                ip_address=self._get_client_ip(self.request),
            )

    def perform_update(self, serializer):
        with transaction.atomic():
            instance = serializer.instance
            old_data = self._serialize_instance(instance)
            super().perform_update(serializer)
            instance.refresh_from_db()
            new_data = self._serialize_instance(instance)

            # محاسبه تفاوت‌ها
            changes = {}
            for key in set(list(old_data.keys()) + list(new_data.keys())):
                old_val = old_data.get(key)
                new_val = new_data.get(key)
                if old_val != new_val:
                    changes[key] = {'before': old_val, 'after': new_val}

            if changes:
                AuditLog.objects.create(
                    user=self.request.user if self.request.user.is_authenticated else None,
                    action='UPDATE',
                    model_name=self._get_model_name(),
                    object_id=instance.pk,
                    object_repr=str(instance)[:300],
                    changes=changes,
                    ip_address=self._get_client_ip(self.request),
                )

    def perform_destroy(self, instance):
        with transaction.atomic():
            obj_data = self._serialize_instance(instance)
            obj_id = instance.pk
            obj_repr = str(instance)[:300]
            model_name = self._get_model_name()
            ip = self._get_client_ip(self.request)
            user = self.request.user if self.request.user.is_authenticated else None

            super().perform_destroy(instance)

            AuditLog.objects.create(
                user=user,
                action='DELETE',
                model_name=model_name,
                object_id=obj_id,
                object_repr=obj_repr,
                changes={'deleted': obj_data},
                ip_address=ip,
            )


# ─────────────────────────────────────────────────────────────────────────────
# ۰. پیمانکاران (Contractor)
# ─────────────────────────────────────────────────────────────────────────────
class ContractorViewSet(AuditMixin, viewsets.ModelViewSet):
    """
    مدیریت پیمانکاران.
    دفتر فنی دسترسی کامل دارد. انباردار فقط می‌تواند لیست را ببیند (GET).
    transaction_count با annotate محاسبه می‌شود (بدون N+1 Query).
    """
    serializer_class = ContractorSerializer
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        search = self.request.query_params.get('search')
        return get_contractor_queryset(search=search)

    def get_permissions(self):
        if self.action in ('list', 'retrieve', 'received_materials'):
            return [IsTechnicalOfficeOrWarehouse()]
        return [IsTechnicalOffice()]

    @action(detail=True, methods=['get'], url_path='received-materials')
    def received_materials(self, request, pk=None):
        """لیست آیدی متریال‌هایی که این پیمانکار تحویل گرفته است"""
        material_ids = WarehouseTransaction.objects.filter(
            contractor_id=pk,
            transaction_type='OUT'
        ).values_list('material_id', flat=True).distinct()
        return Response(list(material_ids))


# ─────────────────────────────────────────────────────────────────────────────
# ۱. رستهٔ کاری (WorkCategory)
# ─────────────────────────────────────────────────────────────────────────────
class WorkCategoryViewSet(AuditMixin, viewsets.ModelViewSet):
    serializer_class = WorkCategorySerializer
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        search = self.request.query_params.get('search')
        return get_work_category_queryset(search=search)

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsTechnicalOfficeOrWarehouse()]
        return [IsTechnicalOffice()]


# ─────────────────────────────────────────────────────────────────────────────
# ۲. کالا / متریال (MaterialItem)
# ─────────────────────────────────────────────────────────────────────────────
class MaterialItemViewSet(AuditMixin, viewsets.ModelViewSet):
    serializer_class = MaterialItemSerializer
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        qs = MaterialItem.objects.select_related('work_category').order_by('name')
        params = self.request.query_params

        search = params.get('search')
        if search:
            from django.db.models import Q
            qs = qs.filter(
                Q(name__icontains=search) |
                Q(size__icontains=search) |
                Q(material_type__icontains=search)
            )

        category_id = params.get('category')
        unit = params.get('unit')

        # اعتبارسنجی category_id - باید عدد باشد
        if category_id:
            if not category_id.isdigit():
                return qs.none()
            qs = qs.filter(work_category_id=int(category_id))

        if unit:
            valid_units = {'KG', 'M', 'SQM', 'PCS'}
            unit_upper = unit.upper()
            if unit_upper in valid_units:
                qs = qs.filter(unit=unit_upper)

        return qs

    @staticmethod
    def _lock_catalog():
        from django.db import connection

        # Serialize infrequent catalog edits without merging historical duplicates.
        if connection.vendor == 'postgresql':
            with connection.cursor() as cursor:
                cursor.execute('SELECT pg_advisory_xact_lock(48191, 1)')

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        self._lock_catalog()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        existing = serializer.matching_items(serializer.validated_data).first()
        if existing:
            return Response(self.get_serializer(existing).data)
        self.perform_create(serializer)
        return Response(serializer.data, status=201, headers=self.get_success_headers(serializer.data))

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        self._lock_catalog()
        return super().update(request, *args, **kwargs)

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsTechnicalOfficeOrWarehouse()]
        return [IsTechnicalOffice()]


# ─────────────────────────────────────────────────────────────────────────────
# ۳. تراکنش انبار (WarehouseTransaction)
# ─────────────────────────────────────────────────────────────────────────────
class WarehouseTransactionViewSet(AuditMixin, viewsets.ModelViewSet):
    def handle_exception(self, exc):
        from django.core.exceptions import ValidationError as ModelValidationError
        from rest_framework.exceptions import ValidationError

        if isinstance(exc, ModelValidationError):
            exc = ValidationError(getattr(exc, 'message_dict', exc.messages))
        return super().handle_exception(exc)

    serializer_class = WarehouseTransactionSerializer
    pagination_class = StandardResultsSetPagination

    def get_serializer_class(self):
        if self.action == 'list':
            return WarehouseTransactionListSerializer
        return super().get_serializer_class()

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsTechnicalOfficeOrWarehouse()]
        return [IsWarehouseKeeper()]

    def get_queryset(self):
        qs = WarehouseTransaction.objects.select_related(
            'material', 'material__work_category', 'contractor'
        ).order_by('-created_at')

        if self.action == 'list':
            qs = qs.defer('bill_of_lading_image', 'exit_document_image')

        params = self.request.query_params

        # جستجوی متنی پیشرفته
        search = params.get('search')
        if search:
            from django.db.models import Q
            qs = qs.filter(
                Q(material__name__icontains=search) |
                Q(contractor__first_name__icontains=search) |
                Q(contractor__last_name__icontains=search) |
                Q(bill_of_lading__icontains=search) |
                Q(contract_number__icontains=search)
            )

        # اعتبارسنجی type
        txn_type = params.get('type', '').upper()
        if txn_type in ('IN', 'OUT'):
            qs = qs.filter(transaction_type=txn_type)

        # اعتبارسنجی contractor (باید عدد باشد)
        contractor = params.get('contractor')
        if contractor:
            if contractor.isdigit():
                qs = qs.filter(contractor_id=int(contractor))

        # اعتبارسنجی material (باید عدد باشد)
        material = params.get('material')
        if material:
            if material.isdigit():
                qs = qs.filter(material_id=int(material))

        # اعتبارسنجی تاریخ‌ها
        from .utils import parse_date_query_param
        from_date = parse_date_query_param(params.get('from_date', ''))
        if from_date:
            qs = qs.filter(date__gte=from_date)

        to_date = parse_date_query_param(params.get('to_date', ''))
        if to_date:
            qs = qs.filter(date__lte=to_date)

        return qs

    @action(detail=False, methods=['get'], url_path='contractor-contracts')
    def contractor_contracts(self, request):
        """
        لیست قراردادهای یک پیمانکار و متریال را برمی‌گرداند.
        """
        contractor_id = request.query_params.get('contractor_id')
        material_id = request.query_params.get('material_id')

        if not contractor_id or not material_id:
            return Response([])

        qs = WarehouseTransaction.objects.filter(
            contractor_id=contractor_id,
            material_id=material_id
        ).exclude(
            contract_number__isnull=True
        ).exclude(
            contract_number=''
        ).values('contract_number', 'contract_subject').distinct()

        return Response(list(qs))

    def destroy(self, request, *args, **kwargs):
        from django.utils import timezone
        from datetime import timedelta
        instance = self.get_object()
        limit = timezone.now() - timedelta(hours=24)
        if instance.created_at < limit:
            return Response(
                {'detail': 'تراکنش‌های بیش از ۲۴ ساعت گذشته قابل حذف نیستند.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        return super().destroy(request, *args, **kwargs)


# ─────────────────────────────────────────────────────────────────────────────
# ۴. تاییدیه عملکرد دفتر فنی (TechnicalOfficeApproval)
# ─────────────────────────────────────────────────────────────────────────────
class TechnicalOfficeApprovalViewSet(AuditMixin, viewsets.ModelViewSet):
    serializer_class = TechnicalOfficeApprovalSerializer
    pagination_class = StandardResultsSetPagination

    def get_permissions(self):
        return [IsTechnicalOffice()]

    def get_queryset(self):
        qs = TechnicalOfficeApproval.objects.select_related(
            'contractor', 'material', 'material__work_category'
        ).order_by('-created_at')


        params = self.request.query_params

        # جستجوی متنی پیشرفته
        search = params.get('search')
        if search:
            from django.db.models import Q
            qs = qs.filter(
                Q(material__name__icontains=search) |
                Q(contractor__first_name__icontains=search) |
                Q(contractor__last_name__icontains=search) |
                Q(contract_number__icontains=search)
            )

        contractor = params.get('contractor')
        if contractor and contractor.isdigit():
            qs = qs.filter(contractor_id=int(contractor))

        material = params.get('material')
        if material and material.isdigit():
            qs = qs.filter(material_id=int(material))

        from .utils import parse_date_query_param
        from_date = parse_date_query_param(params.get('from_date', ''))
        if from_date:
            qs = qs.filter(approval_date__gte=from_date)

        to_date = parse_date_query_param(params.get('to_date', ''))
        if to_date:
            qs = qs.filter(approval_date__lte=to_date)

        return qs

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        if getattr(request.user, 'role', None) != 'TECHNICAL' and not request.user.is_superuser:
            return Response(
                {'detail': 'این بخش فقط برای دفتر فنی قابل دسترسی است.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        data = get_technical_approval_summary_data()
        return Response(data)


# ─────────────────────────────────────────────────────────────────────────────
# ۵. دانلود گزارش بالانس متریال (اکسل)
# ─────────────────────────────────────────────────────────────────────────────
@api_view(['GET'])
@throttle_classes([DownloadReportThrottle])
@permission_classes([CanDownloadBalanceReport])
def download_balance(request):
    # اعتبارسنجی ورودی‌ها
    contractor_id = request.GET.get('contractor_id')
    material_id   = request.GET.get('material_id')

    if contractor_id:
        if not contractor_id.isdigit():
            return Response({'error': 'شناسه پیمانکار نامعتبر است.'}, status=status.HTTP_400_BAD_REQUEST)
        contractor_id = int(contractor_id)

    if material_id:
        if not material_id.isdigit():
            return Response({'error': 'شناسه متریال نامعتبر است.'}, status=status.HTTP_400_BAD_REQUEST)
        material_id = int(material_id)

    return get_balance_excel_response(
        contractor_id=contractor_id, 
        material_id=material_id, 
        is_superuser=request.user.is_superuser
    )


# ─────────────────────────────────────────────────────────────────────────────
# ۶. دانلود گزارش موازنه کل (اکسل)
# ─────────────────────────────────────────────────────────────────────────────
def _queue_export(request, kind, worker):
    import logging
    from .models import ExportTask

    task = ExportTask.objects.create(owner=request.user, task_type=kind)
    try:
        worker.apply_async(args=(str(task.pk), request.user.is_superuser, None),
                           task_id=str(task.pk), retry=False)
    except Exception:
        logging.getLogger(__name__).exception("Could not enqueue export %s", task.pk)
        message = 'ارسال گزارش به صف انجام نشد. دوباره تلاش کنید.'
        # A worker may already have claimed the job when the broker timed out.
        if ExportTask.objects.filter(pk=task.pk, status='PENDING').update(
                status='FAILURE', error_message=message):
            return Response({'detail': message, 'task_id': str(task.pk)}, status=503)
        task.refresh_from_db()
    return Response({'task_id': str(task.pk), 'status': task.status,
                     'progress': task.progress, 'eta': task.eta})


@api_view(['POST'])
@throttle_classes([DownloadReportThrottle])
@permission_classes([CanDownloadBalanceReport])
def download_global_balance(request):
    from .tasks import generate_global_balance_excel_task
    return _queue_export(request, 'excel', generate_global_balance_excel_task)


@api_view(['POST'])
@throttle_classes([DownloadReportThrottle])
@permission_classes([CanDownloadBalanceReport])
def download_global_pdf(request):
    from .tasks import generate_global_balance_pdf_task
    return _queue_export(request, 'pdf', generate_global_balance_pdf_task)


@api_view(['GET'])
@permission_classes([CanDownloadBalanceReport])
def export_file(request, task_id):
    from django.http import FileResponse, Http404
    from django.shortcuts import get_object_or_404
    from .models import ExportTask
    from .tasks import export_storage

    task = get_object_or_404(ExportTask.visible_to(request.user), pk=task_id, status='SUCCESS')
    if not task.storage_name:
        raise Http404
    try:
        stream = export_storage().open(task.storage_name, 'rb')
    except FileNotFoundError:
        raise Http404
    ext = 'pdf' if task.task_type == 'pdf' else 'xlsx'
    response = FileResponse(stream, as_attachment=True, filename=f'balance-{task.pk}.{ext}')
    response['Cache-Control'] = 'private, no-store'
    return response


@api_view(['GET'])
@permission_classes([CanDownloadBalanceReport])
def export_task_status(request, task_id):
    """
    بررسی وضعیت پیشرفت تسک تولید فایل اکسل گزارش موازنه کل در پس‌زمینه.
    """
    from .models import ExportTask
    from django.shortcuts import get_object_or_404

    task = get_object_or_404(ExportTask.visible_to(request.user), pk=task_id)
    phase = None
    if task.status in ('PENDING', 'PROCESSING'):
        if task.progress < 20:
            phase = 'در حال خواندن دیتابیس...'
        elif task.progress < 95:
            phase = 'در حال ساخت فایل اکسل...'
        else:
            phase = 'در حال نهایی‌سازی فایل...'
    return Response({
        'task_id': str(task.id),
        'status': task.status,
        'progress': task.progress,
        'eta': task.eta,
        'phase': phase,
        'file_url': task.file_url,
        'error_message': task.error_message,
        'created_at': task.created_at
    })


@api_view(['POST'])
@permission_classes([CanDownloadBalanceReport])
def cancel_export_task(request, task_id):
    """
    لغو تسک تولید گزارش در پس‌زمینه و متوقف کردن فرآیند سلری.
    """
    from .models import ExportTask
    from django.shortcuts import get_object_or_404
    from .tasks import send_task_progress

    tasks = ExportTask.visible_to(request.user)
    task = get_object_or_404(tasks, pk=task_id)
    if tasks.filter(pk=task_id, status__in=['PENDING', 'PROCESSING']).update(
            status='CANCELLED', error_message='توسط کاربر لغو شد.', progress=0, eta=0):
        send_task_progress(str(task_id), 0, status='CANCELLED')
        return Response({'status': 'CANCELLED'})
    task.refresh_from_db()
    return Response({'status': task.status})


@api_view(['GET'])
@permission_classes([CanDownloadBalanceReport])
def active_export_tasks(request):
    """
    دریافت لیست تسک‌های فعال اخیر (برای لود مجدد در صورت رفرش صفحه فرانت‌اند).
    تسک‌هایی که در وضعیت PENDING یا PROCESSING هستند و در ۱ ساعت اخیر ساخته شده‌اند.
    """
    from .models import ExportTask
    from django.utils import timezone
    from datetime import timedelta
    
    one_hour_ago = timezone.now() - timedelta(hours=1)
    
    # دریافت تسک‌های فعال
    tasks = ExportTask.visible_to(request.user).filter(
        status__in=('PENDING', 'PROCESSING'),
        created_at__gte=one_hour_ago
    )
    
    data = []
    for task in tasks:
        data.append({
            'task_id': str(task.id),
            'status': task.status,
            'progress': task.progress,
            'eta': task.eta,
            'type': task.task_type,
            'is_owner': task.owner_id == request.user.pk,
            'file_url': task.file_url,
            'error_message': task.error_message,
            'created_at': task.created_at.isoformat() if task.created_at else None
        })
    return Response(data)


# ─────────────────────────────────────────────────────────────────────────────
# ۷. دانلود گزارش بالانس متریال (PDF)
# ─────────────────────────────────────────────────────────────────────────────
@api_view(['GET'])
@throttle_classes([DownloadReportThrottle])
@permission_classes([CanDownloadBalanceReport])
def download_balance_pdf(request):
    contractor_ids_str = request.GET.get('contractor_ids')
    material_ids_str   = request.GET.get('material_ids')
    contractor_id = request.GET.get('contractor_id')
    material_id   = request.GET.get('material_id')
    from_date     = request.GET.get('from_date')
    to_date       = request.GET.get('to_date')
    status_filter = request.GET.get('status')

    contractor_ids = []
    if contractor_ids_str:
        contractor_ids = [int(x.strip()) for x in contractor_ids_str.split(',') if x.strip().isdigit()]
    elif contractor_id and contractor_id.isdigit():
        contractor_ids = [int(contractor_id)]

    material_ids = []
    if material_ids_str:
        material_ids = [int(x.strip()) for x in material_ids_str.split(',') if x.strip().isdigit()]
    elif material_id and material_id.isdigit():
        material_ids = [int(material_id)]

    return get_balance_pdf_response(
        contractor_ids=contractor_ids or None, 
        material_ids=material_ids or None,
        from_date=from_date,
        to_date=to_date,
        status_filter=status_filter
    )


# ─────────────────────────────────────────────────────────────────────────────
# ۸. دانلود لیست تراکنش‌های انبار (اکسل)
# ─────────────────────────────────────────────────────────────────────────────
@api_view(['GET'])
@throttle_classes([DownloadReportThrottle])
@permission_classes([CanDownloadWarehouseReport])
def download_warehouse_inventory(request):
    return get_warehouse_inventory_excel_response(is_superuser=request.user.is_superuser)


# ─────────────────────────────────────────────────────────────────────────────
# API های یکپارچه‌سازی فرانت‌اند (React SPA)
# ─────────────────────────────────────────────────────────────────────────────

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def current_user(request):
    """
    دریافت اطلاعات کاربر لاگین شده فعلی (برای پنل فرانت‌اند).
    برگرداندن فیلدهای پایه و مشخصات پروفایل کاربر.
    """
    user = request.user
    return Response({
        'id': user.id,
        'username': user.username,
        'role': getattr(user, 'role', 'UNKNOWN'),
        'is_superuser': user.is_superuser,
        'first_name': user.first_name,
        'last_name': user.last_name,
        'full_name': user.get_full_name() or user.username,
        'email': user.email,
        'date_joined': user.date_joined.isoformat() if user.date_joined else None,
    })


@api_view(['GET'])
@permission_classes([CanDownloadBalanceReport])
def dashboard_summary(request):
    """
    تولید دیتای داشبورد برای فرانت‌اند (مخصوص دفتر فنی).
    شامل مجموع ورودی، خروجی، کارهای تایید شده و موازنه پیمانکاران.
    """
    data = get_dashboard_summary_data()
    return Response(data)

# ─────────────────────────────────────────────────────────────────────────────
# دانلود خروجی‌های اکسل جدید
# ─────────────────────────────────────────────────────────────────────────────
@api_view(['GET'])
@throttle_classes([DownloadReportThrottle])
@permission_classes([CanDownloadBalanceReport])
def download_contractors(request):
    from .services import get_contractors_excel_response
    return get_contractors_excel_response(is_superuser=request.user.is_superuser)

@api_view(['GET'])
@throttle_classes([DownloadReportThrottle])
@permission_classes([CanDownloadBalanceReport])
def download_approvals(request):
    from .services import get_approvals_excel_response
    return get_approvals_excel_response(is_superuser=request.user.is_superuser)


# ─────────────────────────────────────────────────────────────────────────────
# ۹. دانلود خروجی CSV موازنه کل (سریع‌ترین مسیر برای داده‌های کامل)
# ─────────────────────────────────────────────────────────────────────────────
@api_view(['GET'])
@throttle_classes([DownloadReportThrottle])
@permission_classes([CanDownloadBalanceReport])
def global_balance_csv(request):
    """
    خروجی CSV کامل موازنه کل کارگاه با StreamingHttpResponse.
    سریع‌ترین مسیر برای دانلود تمام داده‌ها بدون نیاز به Celery.
    """
    return get_global_balance_csv_streaming_response()


# ─────────────────────────────────────────────────────────────────────────────
# استعلام آمارهای زنده (برای فرم‌های تاییدیه و خروج انبار)
# ─────────────────────────────────────────────────────────────────────────────
@api_view(['GET'])
@permission_classes([IsTechnicalOfficeOrWarehouse])
def live_material_inventory(request):
    """موجودی لحظه‌ای یک متریال را برمی‌گرداند"""
    material_id = request.GET.get('material_id')
    if not material_id:
        return Response({'detail': 'شناسه متریال الزامی است.'}, status=400)
    
    data = get_live_material_inventory_data(material_id)
    return Response(data)

@api_view(['GET'])
@permission_classes([IsTechnicalOfficeOrWarehouse])
def global_material_inventory(request):
    """لیست کامل متریال‌ها به همراه موجودی را برمی‌گرداند"""
    materials = get_global_material_inventory_queryset()
    
    paginator = StandardResultsSetPagination()
    paginated_materials = paginator.paginate_queryset(materials, request)
    
    data = []
    for mat in paginated_materials:
        current_stock = mat.total_in - mat.total_out
        data.append({
            'id': mat.id,
            'name': mat.name,
            'size': mat.size,
            'thickness': mat.thickness,
            'material_type': mat.material_type,
            'unit_display': mat.get_unit_display(),
            'work_category_name': mat.work_category.name if mat.work_category else '—',
            'total_in': mat.total_in,
            'total_out': mat.total_out,
            'current_stock': current_stock,
        })
        
    return paginator.get_paginated_response(data)


@api_view(['GET'])
@permission_classes([IsTechnicalOfficeOrWarehouse])
def inbound_summary(request):
    """لیست گروه‌بندی‌شده متریال‌های ورودی به همراه مجموع ورودی (برای Inbound Modal)"""
    search_query = request.GET.get('search', '')
    summary_qs = get_inbound_summary_queryset(search_query)
    
    paginator = StandardResultsSetPagination()
    paginated_summary = paginator.paginate_queryset(summary_qs, request)
    
    from balance.models import MaterialItem
    unit_choices = dict(MaterialItem.UNIT_CHOICES)
    
    data = []
    for item in paginated_summary:
        data.append({
            'name': item['name'],
            'unit': item['unit'],
            'unit_display': unit_choices.get(item['unit'], item['unit']),
            'total_in': item['total_in']
        })
        
    return paginator.get_paginated_response(data)


@api_view(['GET'])
@permission_classes([IsTechnicalOfficeOrWarehouse])
def inbound_details(request):
    """جزئیات یک متریال ورودی بر اساس نام و واحد"""
    name = request.GET.get('name')
    unit = request.GET.get('unit')
    
    if not name or not unit:
        return Response({'detail': 'نام و واحد متریال الزامی است.'}, status=400)
        
    details_qs = get_inbound_details_queryset(name, unit)
    
    paginator = StandardResultsSetPagination()
    paginated_details = paginator.paginate_queryset(details_qs, request)
    
    data = []
    for mat in paginated_details:
        data.append({
            'id': mat.id,
            'name': mat.name,
            'size': mat.size,
            'thickness': mat.thickness,
            'material_type': mat.material_type,
            'unit_display': mat.get_unit_display(),
            'total_in': mat.total_in,
            'total_out': mat.total_out,
            'current_stock': mat.current_stock,
        })
        
    return paginator.get_paginated_response(data)

@api_view(['GET'])
@permission_classes([IsTechnicalOfficeOrWarehouse])
def live_contractor_material_received(request):
    """مقدار دریافتی لحظه‌ای یک پیمانکار از یک متریال را برمی‌گرداند"""
    material_id = request.GET.get('material_id')
    contractor_id = request.GET.get('contractor_id')
    if not material_id or not contractor_id:
        return Response({'detail': 'شناسه متریال و پیمانکار الزامی است.'}, status=400)
    
    data = get_live_contractor_material_received_data(material_id, contractor_id)
    return Response(data)


# ─────────────────────────────────────────────────────────────────────────────
# ۸. API هشدارهای سیستم (Notifications)
# ─────────────────────────────────────────────────────────────────────────────
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def system_notifications(request):
    """
    لیست هشدارهای سیستم:
    - متریال‌های با موجودی بحرانی (کمتر از ۱۰ درصد کل ورودی)
    """
    data = get_system_notifications_data()
    return Response(data)


# ─────────────────────────────────────────────────────────────────────────────
# ۹. لاگ تغییرات (Audit Log) - فقط سوپریوزر
# ─────────────────────────────────────────────────────────────────────────────
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def audit_logs_list(request):
    """لیست لاگ تغییرات — فقط برای سوپریوزر"""
    if not request.user.is_superuser:
        return Response({'detail': 'دسترسی فقط برای مدیر سیستم مجاز است.'}, status=403)

    qs = AuditLog.objects.select_related('user').all()

    # فیلتر بر اساس نوع عملیات
    action_filter = request.GET.get('action')
    if action_filter and action_filter.upper() in ('CREATE', 'UPDATE', 'DELETE'):
        qs = qs.filter(action=action_filter.upper())

    # فیلتر بر اساس مدل
    model_filter = request.GET.get('model')
    if model_filter:
        qs = qs.filter(model_name__icontains=model_filter)

    paginator = StandardResultsSetPagination()
    paginated_qs = paginator.paginate_queryset(qs, request)
    serializer = AuditLogSerializer(paginated_qs, many=True)
    return paginator.get_paginated_response(serializer.data)


@api_view(['GET'])
@permission_classes([IsTechnicalOfficeOrWarehouse])
def contractor_outbound_summary(request):
    """
    تولید دیتای خروجی انبار به تفکیک پیمانکار، کالا و مشخصات فنی (سایز، جنس، ضخامت)
    """
    data = get_contractor_outbound_summary_data()
    return Response(data)


@api_view(['GET'])
@permission_classes([IsTechnicalOffice])
def technical_approval_summary(request):
    """
    تولید دیتای تاییدیه‌های دفتر فنی به تفکیک پیمانکار، متریال، سایز، جنس و ضخامت،
    به همراه مقدار تحویلی (OUT transactions) و مقدار تایید شده (approvals).
    """
    data = get_technical_approval_summary_details_data()
    return Response(data)


@api_view(['GET'])
@permission_classes([CanDownloadBalanceReport])
def global_balance_rows(request):
    """
    دریافت ردیف‌های گزارش موازنه متریال کل کارگاه برای نمایش در داشبورد فرانت‌اند با پشتیبانی از فیلتر و صفحه‌بندی.
    """
    from .services import get_global_material_balance_rows_data
    
    # خواندن فیلترها و صفحه‌بندی
    search = request.GET.get('search')
    category = request.GET.get('category')
    contractor = request.GET.get('contractor')
    material = request.GET.get('material')
    status_filter = request.GET.get('status')
    return_filters = request.GET.get('return_filters') == 'true'
    
    from rest_framework import serializers

    class PageQuery(serializers.Serializer):
        page = serializers.IntegerField(min_value=1, default=1)
        page_size = serializers.IntegerField(min_value=1, max_value=1000, default=10)

    params = PageQuery(data=request.query_params)
    params.is_valid(raise_exception=True)
    page = params.validated_data['page']
    page_size = params.validated_data['page_size']

    data = get_global_material_balance_rows_data(
        search=search,
        category=category,
        contractor=contractor,
        material=material,
        status=status_filter,
        page=page,
        page_size=page_size,
        return_filters=return_filters
    )
    return Response(data)


# ─────────────────────────────────────────────────────────────────────────────
# داده‌های نموداری داشبورد (Charts API)
# ─────────────────────────────────────────────────────────────────────────────
@api_view(['GET'])
@permission_classes([CanDownloadBalanceReport])
def dashboard_charts(request):
    """
    API اختصاصی برای نمودارهای داشبورد (با قابلیت Caching و Invalidation).
    پارامترها:
        period: week | month | 3months | year | custom
        from_date, to_date: فقط وقتی period=custom (فرمت: YYYY-MM-DD شمسی)
        contractor_id: فیلتر پیمانکار
        material_id: فیلتر متریال
        unit: فیلتر واحد (KG, M, SQM, PCS)
    """
    period = request.GET.get('period', 'month')
    from_date_str = request.GET.get('from_date')
    to_date_str = request.GET.get('to_date')
    contractor_id = request.GET.get('contractor_id')
    material_id = request.GET.get('material_id')
    unit_filter = request.GET.get('unit')

    from django.core.cache import cache
    version = cache.get('dashboard_charts_version', 1)
    cache_key = f"dashboard_charts_v{version}_{period}_{from_date_str}_{to_date_str}_{contractor_id}_{material_id}_{unit_filter}"

    cached_data = cache.get(cache_key)
    if cached_data is not None:
        return Response(cached_data)

    data = get_dashboard_charts_data(
        period=period,
        from_date_str=from_date_str,
        to_date_str=to_date_str,
        contractor_id=contractor_id,
        material_id=material_id,
        unit_filter=unit_filter
    )
    
    cache.set(cache_key, data, timeout=300)
    return Response(data)


