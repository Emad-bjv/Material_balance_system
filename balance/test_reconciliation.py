from datetime import date
from decimal import Decimal as D
from io import BytesIO

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from PIL import Image
from rest_framework.test import APIRequestFactory, force_authenticate

from .models import (
    Contractor, GlobalMaterialBalance, MaterialItem, TechnicalOfficeApproval,
    User, WarehouseTransaction,
)
from .serializers import TechnicalOfficeApprovalSerializer
from .services import rebuild_all_global_balances
from .views import TechnicalOfficeApprovalViewSet, WarehouseTransactionViewSet


class ReconciliationTests(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.user = User.objects.create_user(username='store', role='WAREHOUSE')
        self.contractor = Contractor.objects.create(first_name='Test', last_name='Contractor')
        self.item = MaterialItem.objects.create(name='Pipe', unit='M', waste_percentage=D('5'))
        self.receipt = WarehouseTransaction.objects.create(
            material=self.item, transaction_type='IN', quantity=D('100'),
            date=date.today(), bill_of_lading_image='receipt.png')
        self.contract = dict(contract_number='1', contract_subject='Project')
        self.out = self.issue(**self.contract)

    def issue(self, **fields):
        return WarehouseTransaction.objects.create(
            material=self.item, transaction_type='OUT', contractor=self.contractor,
            quantity=D('30'), date=date.today(), exit_document_image='issue.png', **fields)

    def change(self, row, data=None):
        request = self.factory.delete('/') if data is None else self.factory.patch('/', data, format='multipart' if 'bill_of_lading_image' in data else 'json')
        force_authenticate(request, self.user)
        view = WarehouseTransactionViewSet.as_view({'patch': 'partial_update', 'delete': 'destroy'})
        return view(request, pk=row.pk).status_code

    def stock(self, expected):
        self.item.refresh_from_db()
        self.assertEqual(self.item.current_stock, D(expected))

    def test_approval_and_recalculation(self):
        actor = User.objects.create_user(username='office', role='TECHNICAL')
        req = self.factory.post('/', dict(self.contract, contractor=self.contractor.pk,
            material=self.item.pk, approval_date='1403-01-01', approved_quantity='20.00'))
        force_authenticate(req, actor)
        self.assertEqual(TechnicalOfficeApprovalViewSet.as_view({'post': 'create'})(req).status_code, 201)
        for expected in ('9', '8'):
            row = GlobalMaterialBalance.objects.get()
            self.assertEqual(row.balance, D(expected))
            self.assertEqual(row.allowed_waste, D('10') - D(expected))
            rebuild_all_global_balances()
            self.assertEqual(GlobalMaterialBalance.objects.get().balance, row.balance)
            self.item.waste_percentage = D('10')
            self.item.save(update_fields=['waste_percentage'])

    def test_move_issue(self):
        other = MaterialItem.objects.create(name='Cable', unit='M', current_stock=100)
        self.assertEqual(self.change(self.out, {'material': other.pk}), 200)
        self.stock('100')
        other.refresh_from_db()
        self.assertEqual(other.current_stock, 70)
        self.assertEqual(GlobalMaterialBalance.objects.get().material_id, other.pk)

    def test_invalid_move_rolls_back(self):
        empty = MaterialItem.objects.create(name='Cable', unit='M')
        self.assertEqual(self.change(self.out, {'material': empty.pk}), 400)
        self.stock('70')
        self.out.refresh_from_db()
        self.assertEqual(self.out.material_id, self.item.pk)

    def test_reverse_direction(self):
        stream = BytesIO()
        Image.new('RGB', (2, 2)).save(stream, format='PNG')
        image = SimpleUploadedFile('bill.png', stream.getvalue(), content_type='image/png')
        self.assertEqual(self.change(self.out, {'transaction_type': 'IN', 'bill_of_lading_image': image}), 200)
        self.stock('130')
        self.assertFalse(GlobalMaterialBalance.objects.exists())

    def test_consumed_receipt(self):
        self.assertEqual(self.change(self.receipt), 400)
        self.stock('70')
        self.assertTrue(WarehouseTransaction.objects.filter(pk=self.receipt.pk).exists())

    def test_bulk_delete(self):
        with self.assertRaises(ValidationError):
            WarehouseTransaction.objects.filter(pk=self.receipt.pk).delete()
        WarehouseTransaction.objects.filter(pk=self.out.pk).delete()
        self.stock('100')
        self.assertFalse(GlobalMaterialBalance.objects.exists())

    def test_net_delete(self):
        WarehouseTransaction.objects.all().delete()
        self.stock('0')

    def test_optional_contract_keys(self):
        self.issue()
        self.issue(contract_number='', contract_subject='')
        for _ in range(2):
            self.assertEqual(GlobalMaterialBalance.objects.get(contract_number='').total_issued, 60)
            rebuild_all_global_balances()

    def test_no_explicit_null_contractor(self):
        self.assertEqual(self.change(self.out, {'contractor': None}), 400)
        self.out.refresh_from_db()
        self.assertEqual(self.out.contractor_id, self.contractor.pk)
        self.assertEqual(self.change(self.out, {'quantity': '20'}), 200)
        self.stock('80')

    def test_half_up_note(self):
        approval = TechnicalOfficeApproval(material=self.item, approved_quantity=D('0.10'))
        serializer = TechnicalOfficeApprovalSerializer()
        self.assertIn('0.01', serializer.get_allowed_waste(approval))
        self.assertIn('0.11', serializer.get_balance_note(approval))

    def test_rounded_values_in_both_workbooks(self):
        from openpyxl import load_workbook
        from .services import generate_material_balance_excel, generate_global_material_balance_excel

        TechnicalOfficeApproval.objects.create(
            contractor=self.contractor, material=self.item, approved_quantity=D('0.10'),
            approval_date=date.today(), **self.contract)
        for generate, waste, balance in (
            (generate_material_balance_excel, 'M6', 'N6'),
            (generate_global_material_balance_excel, 'N7', 'O7'),
        ):
            sheet = load_workbook(BytesIO(generate())).active
            self.assertEqual(sheet[waste].value, 0.01)
            self.assertEqual(sheet[balance].value, 29.89)

    def test_approval_with_legacy_blank_keys(self):
        self.issue()
        self.issue(contract_subject='', contract_number='')
        for key in (None, ''):
            TechnicalOfficeApproval.objects.create(
                contractor=self.contractor, material=self.item, approved_quantity=D('10'),
                contract_number=key, contract_subject=key, approval_date=date.today())
        for _ in range(2):
            row = GlobalMaterialBalance.objects.get(contract_number='')
            self.assertEqual((row.total_issued, row.approved_work, row.balance), (60, 20, 39))
            rebuild_all_global_balances()

    def test_approval_removed_returns_to_pending(self):
        approval = TechnicalOfficeApproval.objects.create(
            contractor=self.contractor, material=self.item, approved_quantity=D('10'),
            approval_date=date.today(), **self.contract)
        approval.delete()
        row = GlobalMaterialBalance.objects.get()
        self.assertIsNone(row.balance)
        self.assertEqual(row.allowed_waste, 0)

    def test_status_filters_after_approval(self):
        from .services import get_global_material_balance_rows_data as report

        statuses = report(page_size=10, return_filters=True)['filters']['statuses']
        self.assertEqual(len(report(status=statuses[3])), 1)
        approval = TechnicalOfficeApproval.objects.create(
            contractor=self.contractor, material=self.item, approved_quantity=D('10'),
            approval_date=date.today(), **self.contract)
        self.assertEqual(len(report(status=statuses[1])), 1)
        self.assertEqual(len(report(status=statuses[3])), 0)
        approval.approved_quantity = D('40')
        approval.save()
        self.assertEqual(len(report(status=statuses[0])), 1)
        self.item.waste_percentage = D('0')
        self.item.save(update_fields=['waste_percentage'])
        approval.approved_quantity = D('30')
        approval.save()
        self.assertEqual(len(report(status=statuses[2])), 1)

    def test_stale_instance_delete_uses_persisted_quantity(self):
        stale = WarehouseTransaction.objects.get(pk=self.out.pk)
        self.assertEqual(self.change(self.out, {'quantity': '25'}), 200)
        stale.delete()
        self.stock('100')

    def test_move_approval_to_another_contract(self):
        approval = TechnicalOfficeApproval.objects.create(
            contractor=self.contractor, material=self.item, approved_quantity=D('20'),
            approval_date=date.today(), **self.contract)
        approval.contract_number = '2'
        approval.save()
        self.assertIsNone(GlobalMaterialBalance.objects.get(contract_number='1').balance)
        self.assertEqual(GlobalMaterialBalance.objects.get(contract_number='2').balance, -21)

    def test_partial_save_ignores_unwritten_quantity(self):
        self.out.quantity = D('90')
        self.out.contract_number = '2'
        self.out.save(update_fields=['contract_number'])
        self.stock('70')
        self.assertEqual(GlobalMaterialBalance.objects.get(contract_number='2').total_issued, 30)

    def test_partial_direction_change_clears_old_key(self):
        self.out.transaction_type = 'IN'
        self.out.save(update_fields=['transaction_type'])
        self.out.refresh_from_db()
        self.assertIsNone(self.out.contractor_id)
        self.assertIsNone(self.out.contract_number)
        self.stock('130')
        self.assertFalse(GlobalMaterialBalance.objects.exists())

    def test_rejected_edit_preserves_receipt_and_ledger(self):
        self.assertEqual(self.change(self.receipt, {'quantity': '20'}), 400)
        self.receipt.refresh_from_db()
        self.assertEqual(self.receipt.quantity, 100)
        self.stock('70')
        self.assertEqual(GlobalMaterialBalance.objects.get().total_issued, 30)
