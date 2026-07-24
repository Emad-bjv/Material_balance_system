import base64
import uuid
from django.core.management.base import BaseCommand
from django.core.files.base import ContentFile
from balance.models import WarehouseTransaction

class Command(BaseCommand):
    help = 'Migrate base64 encoded images to MinIO FileFields in batches'

    def handle(self, *args, **options):
        # Fetch only transactions that have base64 text in either field
        qs = WarehouseTransaction.objects.exclude(
            bill_of_lading_image__isnull=True
        ).exclude(
            bill_of_lading_image=''
        ) | WarehouseTransaction.objects.exclude(
            exit_document_image__isnull=True
        ).exclude(
            exit_document_image=''
        )
        
        # Deduplicate
        qs = qs.distinct()
        
        total = qs.count()
        self.stdout.write(f"Starting migration of {total} records...")
        
        processed = 0
        corrupted = 0
        
        for txn in qs.iterator(chunk_size=100):
            updated = False
            
            # Migrate Bill of Lading
            if txn.bill_of_lading_image and not txn.bill_of_lading_file:
                try:
                    # Strip data:image/png;base64, prefix if exists
                    b64_str = txn.bill_of_lading_image.split(',')[-1]
                    img_data = base64.b64decode(b64_str, validate=True)
                    filename = f"bill_{txn.id}_{uuid.uuid4().hex[:8]}.png"
                    txn.bill_of_lading_file.save(filename, ContentFile(img_data), save=False)
                    updated = True
                except Exception as e:
                    self.stderr.write(f"Corrupted bill image on Txn {txn.id}: {e}")
                    corrupted += 1
                    
            # Migrate Exit Document
            if txn.exit_document_image and not txn.exit_document_file:
                try:
                    b64_str = txn.exit_document_image.split(',')[-1]
                    img_data = base64.b64decode(b64_str, validate=True)
                    filename = f"exit_{txn.id}_{uuid.uuid4().hex[:8]}.png"
                    txn.exit_document_file.save(filename, ContentFile(img_data), save=False)
                    updated = True
                except Exception as e:
                    self.stderr.write(f"Corrupted exit doc on Txn {txn.id}: {e}")
                    corrupted += 1
            
            if updated:
                txn.save(update_fields=['bill_of_lading_file', 'exit_document_file'])
                processed += 1
                
            if processed % 10 == 0 and processed > 0:
                self.stdout.write(f"Migrated {processed}/{total} records...")
                
        self.stdout.write(self.style.SUCCESS(f"Migration complete! Processed: {processed}, Corrupted: {corrupted}"))
