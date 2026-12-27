"""
serializers.py - سریالایزرهای DRF برای سیستم بالانس متریال
======================================================================
"""

from rest_framework import serializers
from .models import (
    User,
    Contractor,
    WorkCategory,
    MaterialItem,
    WarehouseTransaction,
    TechnicalOfficeApproval,
    AuditLog,
)


# ─────────────────────────────────────────────────────────────────────────────
# ۱. سریالایزر کاربر و پیمانکار
# ─────────────────────────────────────────────────────────────────────────────
class UserReadSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    full_name = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'full_name', 'email', 'role', 'role_display']
        read_only_fields = fields

    def get_full_name(self, obj) -> str:
        return obj.get_full_name() or obj.username


class ContractorSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    # annotate شده در ViewSet این فیلد را تعریف می‌کند. بدون N+1 Query.
    transaction_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Contractor
        fields = ['id', 'national_id', 'first_name', 'last_name', 'full_name', 'transaction_count']

    def get_full_name(self, obj) -> str:
        return obj.get_full_name()


# ─────────────────────────────────────────────────────────────────────────────
# ۲. سریالایزر رسته کاری (WorkCategory)
# ─────────────────────────────────────────────────────────────────────────────
import re

def is_valid_base64(s):
    # Base64 string validation pattern
    pattern = re.compile(r'^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{2}==)?$')
    return bool(pattern.match(s.replace('\n', '').replace('\r', '').strip()))

class WorkCategorySerializer(serializers.ModelSerializer):
    materials_count = serializers.IntegerField(
        read_only=True,
        default=0
    )
    # Lazy load or use StringRelatedField to prevent circular imports if needed, 
    # but we can use serializers.SerializerMethodField to fetch materials
    materials = serializers.SerializerMethodField()

    class Meta:
        model = WorkCategory
        fields = ['id', 'name', 'description', 'materials_count', 'materials']

    def get_materials(self, obj):
        # We fetch materials explicitly to fulfill the nested serialization requirement
        # To avoid circular imports, we don't use MaterialItemSerializer directly here if it's below
        materials = obj.materials.all()
        return [
            {
                "id": m.id,
                "name": m.name,
                "size": m.size,
                "material_type": m.material_type
            } for m in materials
        ]

    def validate_name(self, value: str) -> str:
        value = value.replace('ي', 'ی').replace('ك', 'ک').strip()
        qs = WorkCategory.objects.filter(name__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("این رسته کاری از قبل وجود دارد.")
        return value


# ─────────────────────────────────────────────────────────────────────────────
# ۳. سریالایزر کالا / متریال (MaterialItem)
# ─────────────────────────────────────────────────────────────────────────────
class MaterialItemSerializer(serializers.ModelSerializer):
    work_category_name = serializers.CharField(source='work_category.name', read_only=True)
    unit_display = serializers.CharField(source='get_unit_display', read_only=True)

    class Meta:
        model = MaterialItem
        fields = [
            'id', 'name', 'work_category', 'work_category_name',
            'size', 'material_type', 'thickness',
            'unit', 'unit_display', 'waste_percentage',
            'low_stock_threshold',
        ]

    def validate_waste_percentage(self, value):
        if value < 0 or value > 100:
            raise serializers.ValidationError("درصد پرتی باید عددی بین ۰ تا ۱۰۰ باشد.")
        return value

    def validate(self, data):
        # Only validate duplicate constraints if we are updating (self.instance is not None).
        # For creation, the ViewSet handles the "get or create" flow.
        if self.instance:
            name = data.get('name', self.instance.name).strip()
            work_category = data.get('work_category', self.instance.work_category)
            material_type = data.get('material_type', self.instance.material_type or '').strip()
            size = data.get('size', self.instance.size or '').strip()
            thickness = data.get('thickness', self.instance.thickness or '').strip()
            unit = data.get('unit', self.instance.unit).strip()

            qs = MaterialItem.objects.filter(
                name__iexact=name,
                work_category=work_category,
                material_type__iexact=material_type,
                size__iexact=size,
                thickness__iexact=thickness,
                unit=unit
            ).exclude(pk=self.instance.pk)

            if qs.exists():
                raise serializers.ValidationError(
                    "این متریال با مشخصات وارد شده (نام، رسته، جنس، سایز، ضخامت و واحد) قبلاً در سیستم ثبت شده است."
                )
        return data


class MaterialItemMinimalSerializer(serializers.ModelSerializer):
    unit_display = serializers.CharField(source='get_unit_display', read_only=True)
    specs = serializers.SerializerMethodField()

    class Meta:
        model = MaterialItem
        fields = ['id', 'name', 'unit', 'unit_display', 'specs', 'waste_percentage']

    def get_specs(self, obj) -> str:
        parts = filter(None, [obj.size, obj.material_type, obj.thickness])
        return " / ".join(parts) or "—"


# ─────────────────────────────────────────────────────────────────────────────
# ۴. سریالایزر تراکنش انبار (WarehouseTransaction)
# ─────────────────────────────────────────────────────────────────────────────
class Base64ImageField(serializers.FileField):
    """
    A Django REST framework field for handling file-uploads through raw post data.
    It uses base64 for encoding and decoding the contents of the file.
    """
    def to_internal_value(self, data):
        if isinstance(data, str):
            if 'data:' in data and ';base64,' in data:
                header, data = data.split(';base64,')
            try:
                import base64
                import uuid
                from django.core.files.base import ContentFile
                decoded_file = base64.b64decode(data, validate=True)
                file_name = str(uuid.uuid4())[:12] + ".png"
                data = ContentFile(decoded_file, name=file_name)
            except Exception:
                raise serializers.ValidationError("فرمت تصویر نامعتبر است. فقط Base64 مجاز است.")
        return super().to_internal_value(data)


import datetime
import jdatetime

class JalaliDateField(serializers.DateField):
    """
    A DRF Serializer field that accepts Jalali (Solar) date strings (e.g. '1402-05-12' or '1402/05/12')
    or standard Gregorian date strings/objects, converting them to standard datetime.date for ORM storage.
    When serializing for JSON response, formats as Jalali string 'YYYY-MM-DD'.
    """
    def to_internal_value(self, data):
        if isinstance(data, jdatetime.date):
            return data.togregorian()
        if isinstance(data, datetime.date):
            return data
        if isinstance(data, str):
            data = data.strip()
            if not data:
                return None
            import re
            parts = [int(p) for p in re.split(r'[-/]', data) if p.isdigit()]
            if len(parts) == 3:
                if parts[0] > 1700:
                    try:
                        return datetime.date(parts[0], parts[1], parts[2])
                    except ValueError:
                        raise serializers.ValidationError("تاریخ میلادی نامعتبر است.")
                else:
                    try:
                        return jdatetime.date(parts[0], parts[1], parts[2]).togregorian()
                    except ValueError:
                        raise serializers.ValidationError("تاریخ شمسی نامعتبر است.")
        return super().to_internal_value(data)

    def to_representation(self, value):
        if value is None:
            return None
        if isinstance(value, datetime.date):
            try:
                j_date = jdatetime.date.fromgregorian(date=value)
                return j_date.strftime('%Y-%m-%d')
            except Exception:
                return str(value)
        if isinstance(value, jdatetime.date):
            return value.strftime('%Y-%m-%d')
        return str(value)


class WarehouseTransactionSerializer(serializers.ModelSerializer):
    material_detail = MaterialItemSerializer(source='material', read_only=True)
    contractor_detail = ContractorSerializer(source='contractor', read_only=True)
    transaction_type_display = serializers.CharField(source='get_transaction_type_display', read_only=True)
    bill_of_lading_image = Base64ImageField(required=False, allow_null=True)
    exit_document_image = Base64ImageField(required=False, allow_null=True)
    date = JalaliDateField()

    class Meta:
        model = WarehouseTransaction
        fields = [
            'id',
            'transaction_type', 'transaction_type_display',
            'material', 'material_detail',
            'quantity',
            'bill_of_lading', 'bill_of_lading_image',
            'contract_number', 'contract_subject', 'exit_document_image',
            'contractor', 'contractor_detail',
            'date', 'created_at',
        ]
        read_only_fields = ['created_at']

    def validate(self, data):
        txn_type = data.get('transaction_type', getattr(self.instance, 'transaction_type', None))

        if txn_type == 'IN':
            img = data.get('bill_of_lading_image', getattr(self.instance, 'bill_of_lading_image', None))
            if not img:
                raise serializers.ValidationError({'bill_of_lading_image': 'برای ورود انبار تصویر بارنامه الزامی است.'})
        elif txn_type == 'OUT':
            if not data.get('contractor', getattr(self.instance, 'contractor_id', None)):
                raise serializers.ValidationError({'contractor': 'برای خروج انبار پیمانکار الزامی است.'})
            img = data.get('exit_document_image', getattr(self.instance, 'exit_document_image', None))
            if not img:
                raise serializers.ValidationError({'exit_document_image': 'برای خروج انبار تصویر حواله الزامی است.'})
        return data

    def validate_quantity(self, value):
        if value <= 0:
            raise serializers.ValidationError("مقدار باید عددی بزرگ‌تر از صفر باشد.")
        return value


class WarehouseTransactionListSerializer(WarehouseTransactionSerializer):
    class Meta(WarehouseTransactionSerializer.Meta):
        fields = [
            'id',
            'transaction_type', 'transaction_type_display',
            'material', 'material_detail',
            'quantity',
            'bill_of_lading',
            'contract_number', 'contract_subject',
            'contractor', 'contractor_detail',
            'date', 'created_at',
        ]


# ─────────────────────────────────────────────────────────────────────────────
# ۵. سریالایزر تاییدیه دفتر فنی (TechnicalOfficeApproval)
# ─────────────────────────────────────────────────────────────────────────────
class TechnicalOfficeApprovalSerializer(serializers.ModelSerializer):
    contractor_detail = ContractorSerializer(source='contractor', read_only=True)
    material_detail   = MaterialItemMinimalSerializer(source='material', read_only=True)
    allowed_waste = serializers.SerializerMethodField()
    balance_note  = serializers.SerializerMethodField()
    approval_date = JalaliDateField()

    class Meta:
        model = TechnicalOfficeApproval
        fields = [
            'id',
            'contractor', 'contractor_detail',
            'material', 'material_detail',
            'approved_quantity',
            'contract_number', 'contract_subject',
            'allowed_waste', 'balance_note',
            'approval_date', 'created_at',
        ]
        read_only_fields = ['created_at', 'allowed_waste', 'balance_note']

    def get_allowed_waste(self, obj) -> str:
        try:
            from .models import GlobalMaterialBalance
            waste, _ = GlobalMaterialBalance.objects.calculate_balance_components(
                total_issued=0,
                approved_work=obj.approved_quantity,
                waste_percentage=obj.material.waste_percentage
            )
            return f"{waste:.2f} {obj.material.get_unit_display()}"
        except Exception:
            return "—"

    def get_balance_note(self, obj) -> str:
        try:
            from .models import GlobalMaterialBalance
            waste, _ = GlobalMaterialBalance.objects.calculate_balance_components(
                0, obj.approved_quantity, obj.material.waste_percentage
            )
            max_allowed = obj.approved_quantity + waste
            return (
                f"پیمانکار مجاز است حداکثر {max_allowed:.2f} "
                f"{obj.material.get_unit_display()} از «{obj.material.name}» دریافت کند."
            )
        except Exception:
            return "—"

    def validate_approved_quantity(self, value):
        if value <= 0:
            raise serializers.ValidationError("مقدار کار تاییدشده باید بزرگ‌تر از صفر باشد.")
        return value


# ─────────────────────────────────────────────────────────────────────────────
# ۶. سریالایزر لاگ تغییرات (AuditLog)
# ─────────────────────────────────────────────────────────────────────────────
class AuditLogSerializer(serializers.ModelSerializer):
    user_display = serializers.SerializerMethodField()
    action_display = serializers.CharField(source='get_action_display', read_only=True)

    class Meta:
        model = AuditLog
        fields = [
            'id', 'user', 'user_display', 'action', 'action_display',
            'model_name', 'object_id', 'object_repr',
            'changes', 'ip_address', 'timestamp',
        ]
        read_only_fields = fields

    def get_user_display(self, obj) -> str:
        if obj.user:
            return obj.user.username
        return "سیستم"
