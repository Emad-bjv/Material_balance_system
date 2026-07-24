from django.db import migrations, models


def populate_contractor_national_ids(apps, schema_editor):
    Contractor = apps.get_model('balance', 'Contractor')
    for contractor in Contractor.objects.all():
        if not contractor.national_id:
            contractor.national_id = f"CNTR-{contractor.id:06d}"
            contractor.save(update_fields=['national_id'])


class Migration(migrations.Migration):

    dependencies = [
        ('balance', '0012_alter_technicalofficeapproval_approval_date_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='contractor',
            name='national_id',
            field=models.CharField(blank=True, help_text='کلید ثابت منحصر به فرد پیمانکار (مانند کد ملی یا شناسه ثبت شرکت).', max_length=20, null=True, verbose_name='شناسه/کد ملی پیمانکار'),
        ),
        migrations.RunPython(
            populate_contractor_national_ids,
            reverse_code=migrations.RunPython.noop
        ),
        migrations.AlterField(
            model_name='contractor',
            name='national_id',
            field=models.CharField(blank=True, help_text='کلید ثابت منحصر به فرد پیمانکار (مانند کد ملی یا شناسه ثبت شرکت).', max_length=20, null=True, unique=True, verbose_name='شناسه/کد ملی پیمانکار'),
        ),
    ]
