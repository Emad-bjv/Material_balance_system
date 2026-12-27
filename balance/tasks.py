from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded
import logging
from django.conf import settings
from .models import ExportTask
from .services import generate_global_material_balance_excel
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync

logger = logging.getLogger(__name__)

def send_task_progress(task_id, progress, status='PROCESSING', file_url=None, error_message=None, eta=None, phase=None):
    try:
        layer = get_channel_layer()
        if layer:
            async_to_sync(layer.group_send)(f'task_{task_id}', {
                'type': 'task.update', 'progress': progress, 'status': status,
                'file_url': file_url, 'error_message': error_message,
                'eta': eta, 'phase': phase,
            })
    except Exception:
        logger.warning("Export notification unavailable for %s", task_id, exc_info=True)


def export_storage():
    from django.core.files.storage import FileSystemStorage
    return getattr(settings, 'EXPORT_STORAGE', None) or FileSystemStorage(
        location=settings.PRIVATE_EXPORT_ROOT, file_permissions_mode=0o600
    )


def _save_export_file(file_name, file_bytes):
    from django.core.files.base import ContentFile
    return export_storage().save(f'exports/{file_name}', ContentFile(file_bytes))


def _run_export(task_id, kind, generate, is_superuser):
    from django.urls import reverse

    tasks = ExportTask.objects.filter(pk=task_id, task_type=kind)
    if not tasks.filter(status='PENDING').update(status='PROCESSING', progress=1):
        return
    running = tasks.filter(status='PROCESSING')
    saved = None
    try:
        payload = generate(is_superuser=is_superuser, task_id=task_id)
        if not payload:
            raise ValueError('Empty report')
        if not running.exists():
            return
        ext = 'xlsx' if kind == 'excel' else 'pdf'
        saved = _save_export_file(f'global_material_balance_{task_id}.{ext}', payload)
        url = reverse('export-file', kwargs={'task_id': task_id})
        if running.update(status='SUCCESS', progress=100, eta=0, file_url=url, storage_name=saved):
            saved = None
            send_task_progress(task_id, 100, status='SUCCESS', file_url=url)
    except Exception as exc:
        logger.exception("Export failed for %s", task_id)
        message = ('زمان تهیه گزارش به پایان رسید.' if isinstance(exc, SoftTimeLimitExceeded)
                   else 'تهیه گزارش انجام نشد. دوباره تلاش کنید.')
        if running.update(status='FAILURE', error_message=message, progress=0, eta=0):
            send_task_progress(task_id, 0, status='FAILURE', error_message=message)
    finally:
        if saved:
            export_storage().delete(saved)


@shared_task(soft_time_limit=1800, time_limit=1860)
def generate_global_balance_excel_task(task_id, is_superuser, resume_from=None):
    _run_export(task_id, 'excel', generate_global_material_balance_excel, is_superuser)


@shared_task(soft_time_limit=1800, time_limit=1860)
def generate_global_balance_pdf_task(task_id, is_superuser, resume_from=None):
    from .pdf_service import generate_global_material_balance_pdf
    _run_export(task_id, 'pdf', generate_global_material_balance_pdf, is_superuser)
