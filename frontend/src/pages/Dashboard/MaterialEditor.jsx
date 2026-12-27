import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

const blank = { name: '', unit: 'KG', size: '', thickness: '', material_type: '',
  work_category: '', low_stock_threshold: '0', waste_percentage: '0' };

async function catalog(path) {
  const rows = [];
  for (let page = 1; ; page++) {
    const { data } = await api.get(path, { params: { page, page_size: 500 } });
    rows.push(...(data.results || data));
    if (!data.next) return rows;
  }
}

export default function MaterialEditor() {
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const { showToast } = useToast();
  const cache = useQueryClient();
  const items = useQuery({ queryKey: ['materials', 'catalog'], queryFn: () => catalog('materials/') });
  const groups = useQuery({ queryKey: ['categories', 'catalog'], queryFn: () => catalog('categories/') });
  const field = key => ({
    value: form[key] ?? '',
    onChange: e => setForm({ ...form, [key]: e.target.value }),
  });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const payload = Object.fromEntries(Object.keys(blank).map(key => [key, form[key]]));
      payload.work_category ||= null;
      const result = form.id ? await api.patch('materials/' + form.id + '/', payload)
        : await api.post('materials/', payload);
      const duplicate = !form.id && result.status === 200;
      showToast(duplicate ? 'کالا قبلاً ثبت شده است.' : 'کالا ذخیره شد.', duplicate ? 'info' : 'success');
      setForm(duplicate ? result.data : blank);
      for (const key of ['categories', 'materials', 'warehouseInventory']) {
        cache.invalidateQueries({ queryKey: [key] });
      }
    } catch (error) {
      const details = error.response?.data;
      showToast(details && typeof details === 'object' ? Object.values(details).flat().join(' ') : 'ذخیره کالا انجام نشد.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="section-panel" onSubmit={submit}>
      <h2 className="section-title">تعریف و ویرایش کالا</h2>
      <label className="form-group">انتخاب کالا
        <select className="form-control" value={form.id || ''}
          onChange={e => setForm(items.data?.find(item => item.id === Number(e.target.value)) || blank)}>
          <option value="">کالای جدید</option>
          {items.data?.map(item => <option key={item.id} value={item.id}>
            {[item.name, item.work_category_name, item.material_type, item.size, item.thickness, item.unit].filter(Boolean).join(' · ')}
          </option>)}
        </select>
      </label>
      <div className="grid grid-cols-2">
        {Object.entries({ name: 'نام کالا', material_type: 'جنس', size: 'سایز', thickness: 'ضخامت' }).map(([key, title]) =>
          <label key={key} className="form-group">{title}
            <input className="form-control" required={key === 'name'} {...field(key)} />
          </label>)}
        <label className="form-group">رسته کاری
          <select className="form-control" {...field('work_category')}>
            <option value="">بدون رسته</option>
            {groups.data?.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </label>
        <label className="form-group">واحد
          <select className="form-control" {...field('unit')}>
            <option value="KG">کیلوگرم</option><option value="M">متر</option>
            <option value="SQM">متر مربع</option><option value="PCS">عدد</option>
          </select>
        </label>
        <label className="form-group">درصد پرتی مجاز
          <input required className="form-control" type="number" min="0" max="100" step="0.01" {...field('waste_percentage')} />
        </label>
        <label className="form-group">آستانه هشدار موجودی
          <input required className="form-control" type="number" min="0" step="0.01" {...field('low_stock_threshold')} />
        </label>
      </div>
      <button className="btn btn-primary" disabled={busy}>{form.id ? 'ذخیره تغییرات' : 'ثبت کالا'}</button>
    </form>
  );
}
