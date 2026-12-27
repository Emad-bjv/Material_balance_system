import base64
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework.exceptions import ValidationError
from rest_framework.test import APITestCase

from .models import ExportTask, MaterialItem, User
from .serializers import Base64ImageField, JalaliDateField
from .tasks import generate_global_balance_excel_task as excel_job


class StageTwoTests(APITestCase):
    def setUp(self):
        self.tech = User.objects.create_user('office', role='TECHNICAL')
        self.other = User.objects.create_user('colleague', role='TECHNICAL')
        self.store = User.objects.create_user('store', role='WAREHOUSE')
        self.admin = User.objects.create_superuser('admin')
        self.client.force_authenticate(self.tech)
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        settings = override_settings(PRIVATE_EXPORT_ROOT=temp.name, EXPORT_STORAGE=None)
        settings.enable()
        self.addCleanup(settings.disable)

    def test_shared_inventory(self):
        for actor in (self.tech, self.admin, self.store):
            self.client.force_authenticate(actor)
            self.assertEqual(self.client.get(reverse('balance-download-warehouse')).status_code, 200)

    def test_role_boundaries(self):
        self.client.force_authenticate(self.store)
        self.assertEqual(self.client.get(reverse('balance-contractor-approvals')).status_code, 403)
        self.assertEqual(self.client.get(reverse('balance-active-tasks')).status_code, 403)
        self.assertEqual(self.client.post('/api/materials/', {'name': 'Cable', 'unit': 'M'}).status_code, 403)
        self.assertEqual(self.client.get('/api/materials/').status_code, 200)

    def test_optional_specs_and_case(self):
        path = '/api/materials/'
        first = self.client.post(path, {'name': 'Pipe', 'unit': 'M'}, format='json')
        second = self.client.post(path, {'name': 'pipe', 'unit': 'M', 'size': '', 'thickness': None}, format='json')
        self.assertEqual((first.status_code, second.status_code), (201, 200))
        self.assertEqual(first.data['id'], second.data['id'])
        self.assertEqual(MaterialItem.objects.count(), 1)

    def test_optional_spec_update(self):
        m = MaterialItem.objects.create(name='Pipe', unit='M', size='20')
        url = f'/api/materials/{m.pk}/'
        self.assertEqual(self.client.patch(url, {'size': None}, format='json').status_code, 200)
        MaterialItem.objects.create(name='Pipe', unit='M', size='25')
        self.assertEqual(self.client.patch(url, {'size': '25'}, format='json').status_code, 400)

    def test_invalid_input_cannot_reuse_material(self):
        MaterialItem.objects.create(name='Pipe', unit='M')
        res = self.client.post('/api/materials/', {'name': 'Pipe', 'unit': 'M', 'waste_percentage': 101})
        self.assertEqual(res.status_code, 400)

    def test_pagination(self):
        path = reverse('balance-global-rows')
        for params in ({'page': 0}, {'page': -1}, {'page_size': 0}, {'page_size': 1001}, {'page': 'abc'}):
            self.assertEqual(self.client.get(path, params).status_code, 400)
        self.assertEqual(self.client.get(path, {'page_size': 1000}).status_code, 200)

    def test_dates(self):
        field = JalaliDateField()
        for bad in ('   ', '1402/13/01', '2025-02-29', '1403/x/01/01'):
            with self.assertRaises(ValidationError):
                field.run_validation(bad)
        self.assertEqual(field.run_validation('1403/01/01'), field.run_validation('2024-03-20'))

    def test_scanner_formats(self):
        for fmt, extension in [('JPEG', '.jpg'), ('PNG', '.png'), ('WEBP', '.webp')]:
            buf = BytesIO()
            Image.new('RGB', (8, 8)).save(buf, format=fmt)
            image = Base64ImageField().run_validation(base64.b64encode(buf.getvalue()).decode())
            self.assertTrue(image.name.endswith(extension))
            self.assertEqual(image.read(), buf.getvalue())

    def test_invalid_images(self):
        for data in ('data:image/png;base64,bm90YW5pbWFnZQ==', 'AA=',
                     SimpleUploadedFile('bill.png', b'not an image', content_type='image/png'),
                     SimpleUploadedFile('bill.jpg', b'x' * (5 * 1024 * 1024 + 1))):
            with self.assertRaises(ValidationError):
                Base64ImageField().run_validation(data)

    def test_owner_list_status_and_cancellation(self):
        task = ExportTask.objects.create(owner=self.tech)
        old = ExportTask.objects.create()
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(reverse('balance-active-tasks')).data, [])
        self.assertEqual(self.client.get(reverse('balance-export-status', args=[task.pk])).status_code, 404)
        self.assertEqual(self.client.post(reverse('balance-export-cancel', args=[task.pk])).status_code, 404)
        self.client.force_authenticate(self.tech)
        self.assertEqual(len(self.client.get(reverse('balance-active-tasks')).data), 1)
        self.client.force_authenticate(self.admin)
        self.assertEqual(len(self.client.get(reverse('balance-active-tasks')).data), 2)
        self.assertEqual(self.client.post(reverse('balance-export-cancel', args=[old.pk])).data['status'], 'CANCELLED')

    def test_file_access(self):
        task = ExportTask.objects.create(owner=self.tech)
        excel_job.run(str(task.pk), False)
        task.refresh_from_db()
        self.assertEqual(task.status, 'SUCCESS')
        for actor, expected in ((self.tech, 200), (self.admin, 200), (self.other, 404), (self.store, 403)):
            self.client.force_authenticate(actor)
            response = self.client.get(task.file_url)
            self.assertEqual(response.status_code, expected)
            if expected == 200:
                self.assertTrue(b''.join(response.streaming_content).startswith(b'PK'))

    def test_offline_queue(self):
        for kind in ('excel', 'pdf'):
            endpoint = 'balance-download-global' + ('-pdf' if kind == 'pdf' else '')
            with patch('balance.tasks.generate_global_balance_' + kind + '_task.apply_async',
                       side_effect=ConnectionError('offline')):
                reply = self.client.post(reverse(endpoint))
            self.assertEqual(reply.status_code, 503)
            self.assertEqual(ExportTask.objects.get(pk=reply.data['task_id']).status, 'FAILURE')
        self.assertFalse(ExportTask.objects.filter(status='PENDING').exists())

    def test_cancel_before_worker_start(self):
        task = ExportTask.objects.create(owner=self.tech)
        self.client.post(reverse('balance-export-cancel', args=[task.pk]))
        with patch('balance.tasks.generate_global_material_balance_excel') as generate:
            excel_job.run(str(task.pk), False)
            generate.assert_not_called()
        self.assertEqual(self.client.get(reverse('balance-export-status', args=[task.pk])).data['status'], 'CANCELLED')

    def test_cancel_during_save(self):
        task = ExportTask.objects.create(owner=self.tech)

        def late_save(*args):
            self.client.post(reverse('balance-export-cancel', args=[task.pk]))
            return 'exports/late.xlsx'

        with patch('balance.tasks._save_export_file', side_effect=late_save), patch('balance.tasks.export_storage') as storage:
            excel_job.run(str(task.pk), False)
            storage.return_value.delete.assert_called_once_with('exports/late.xlsx')
        task.refresh_from_db()
        self.assertEqual(task.status, 'CANCELLED')
        self.assertFalse(task.file_url)

    def test_excel_restart_starts_from_scratch(self):
        with patch.object(excel_job, 'apply_async') as enqueue:
            reply = self.client.post(reverse('balance-download-global'), {'resume_from': 'old'})
        task = ExportTask.objects.get(pk=reply.data['task_id'])
        self.assertEqual(task.owner, self.tech)
        self.assertIsNone(enqueue.call_args.kwargs['args'][2])
