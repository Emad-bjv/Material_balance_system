import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import JalaliDatePicker from '../../components/JalaliDatePicker';
import Select from 'react-select';
import DocumentScanner, { ScanButton } from '../../components/DocumentScanner';

const formatInputValue = (val) => {
  if (val === null || val === undefined || val === '') return '';
  const clean = val.toString().replace(/,/g, '');
  const parts = clean.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
};

const selectStyles = {
  control: (base) => ({
    ...base,
    background: 'var(--bg-surface-solid)',
    borderColor: 'var(--border-color)',
    borderRadius: 'var(--radius-md)',
    minHeight: '42px',
    boxShadow: 'none',
    '&:hover': { borderColor: 'var(--primary-500)' }
  }),
  menu: (base) => ({
    ...base,
    background: 'var(--bg-surface-solid)',
    border: '1px solid var(--border-color)',
    zIndex: 9999
  }),
  menuPortal: (base) => ({
    ...base,
    zIndex: 9999
  }),
  option: (base, state) => ({
    ...base,
    background: state.isFocused ? 'var(--bg-body)' : 'transparent',
    color: 'var(--text-main)',
    cursor: 'pointer'
  }),
  singleValue: (base) => ({
    ...base,
    color: 'var(--input-text-color)'
  }),
  input: (base) => ({
    ...base,
    color: 'var(--input-text-color)'
  })
};

/* ─── SVG Icons ──────────────────────────────────────────────── */
const Icons = {
  plus: (
    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M12 4v16m8-8H4"/>
    </svg>
  ),
  arrowDown: (
    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3"/>
    </svg>
  ),
  arrowUp: (
    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"/>
    </svg>
  ),
};

const TransactionForm = ({ onSuccess }) => {
  const [materials, setMaterials] = useState([]);
  const [contractors, setContractors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [liveInventory, setLiveInventory] = useState(null);
  const { showToast } = useToast();

  // Scanner state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerTitle, setScannerTitle] = useState('');
  const [scannerTarget, setScannerTarget] = useState(null); // 'inbound' | 'outbound'
  const [scannedInbound, setScannedInbound] = useState(null);
  const [scannedOutbound, setScannedOutbound] = useState(null);

  const [formData, setFormData] = useState({
    transaction_type: 'OUT',
    material: '',
    quantity: '',
    date: new Date().toISOString().split('T')[0],
    bill_of_lading: '',
    contractor: '',
    contract_number: '',
    contract_subject: '',
  });

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [items, people] = await Promise.all(['materials/', 'contractors/'].map(async path => {
          const rows = [];
          for (let page = 1; ; page++) {
            const { data } = await api.get(path, { params: { page, page_size: 500 } });
            rows.push(...(data.results || data));
            if (!data.next) return rows;
          }
        }));
        setMaterials(items);
        setContractors(people);
      } catch (err) {
        console.error("Error fetching data", err);
      }
    };
    fetchData();
  }, [formData.transaction_type]);

  const materialOptions = materials.map(m => ({
    value: m.id,
    label: [m.name, m.work_category_name, m.material_type, m.size, m.thickness, m.unit].filter(Boolean).join(' · '),
  }));

  useEffect(() => {
    let cancelled = false;
    setLiveInventory(null);
    const fetchLiveInventory = async () => {
      if (formData.transaction_type === 'OUT' && formData.material) {
        try {
          const res = await api.get(`balance/material-inventory/?material_id=${formData.material}`);
          if (!cancelled) setLiveInventory(res.data.current_stock);
        } catch (err) {
          console.error("Error fetching live inventory", err);
          if (!cancelled) setLiveInventory(null);
        }
      } else {
        setLiveInventory(null);
      }
    };
    fetchLiveInventory();
    return () => { cancelled = true; };
  }, [formData.transaction_type, formData.material]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'quantity') {
      const rawVal = value.replace(/,/g, '');
      if (/^[0-9.]*$/.test(rawVal)) {
        const dots = (rawVal.match(/\./g) || []).length;
        if (dots <= 1) {
          setFormData(prev => ({
            ...prev,
            [name]: rawVal
          }));
        }
      }
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (formData.transaction_type === 'IN') {
      if (!formData.material) {
        showToast('کالای موجود را انتخاب کنید.', 'error');
        return;
      }
      if (!scannedInbound) {
        showToast('لطفا تصویر بارنامه را اسکن یا بارگذاری کنید.', 'error');
        return;
      }
    } else if (formData.transaction_type === 'OUT') {
      if (!formData.contractor) {
        showToast('لطفا پیمانکار را انتخاب کنید.', 'error');
        return;
      }
      if (!scannedOutbound) {
        showToast('لطفا تصویر برگه خروج را اسکن یا بارگذاری کنید.', 'error');
        return;
      }
      if (!formData.material) {
        showToast('لطفا تمام مشخصات متریال خروجی را انتخاب کنید.', 'error');
        return;
      }
      if (liveInventory !== null && parseFloat(formData.quantity) > parseFloat(liveInventory)) {
        showToast('مقدار خروجی نمی‌تواند از موجودی انبار بیشتر باشد.', 'error');
        return;
      }
    }

    setLoading(true);
    try {
      // Submit transaction
      const transactionData = {
        transaction_type: formData.transaction_type,
        material: formData.material,
        quantity: formData.quantity,
        date: formData.date,
        bill_of_lading: formData.bill_of_lading,
        bill_of_lading_image: isInbound ? scannedInbound : null,
        contractor: isInbound ? null : formData.contractor,
        contract_number: formData.contract_number,
        contract_subject: formData.contract_subject,
        exit_document_image: isInbound ? null : scannedOutbound
      };

      await api.post('transactions/', transactionData);
      
      // Reset form but keep contractor details
      setFormData({
        ...formData,
        quantity: '',
        bill_of_lading: '',
        contract_number: '',
        contract_subject: '',
        material: '',
      });
      setScannedInbound(null);
      setScannedOutbound(null);
      if (onSuccess) onSuccess();
      showToast('تراکنش با موفقیت ثبت شد', 'success');
    } catch (err) {
      showToast(err.response?.data ? JSON.stringify(err.response.data) : 'خطا در ثبت اطلاعات.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const isInbound = formData.transaction_type === 'IN';

  return (
    <div className="section-panel">
      {/* Form Header with Type Indicator */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
        <div className="section-title" style={{ marginBottom: 0 }}>
          <div className="section-title-icon" style={{ 
            background: isInbound ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)' 
          }}>
            {isInbound ? Icons.arrowDown : Icons.arrowUp}
          </div>
          ثبت تراکنش جدید
        </div>
        {/* Transaction Type Toggle */}
        <div style={{ 
          display: 'flex', 
          background: 'var(--bg-surface-solid)',
          borderRadius: 'var(--radius-full)',
          padding: '3px',
          border: '1px solid var(--border-color)',
        }}>
          <button
            type="button"
            onClick={() => {
              setFormData({...formData, transaction_type: 'OUT', material: ''});
            }}
            style={{
              padding: '0.45rem 1rem',
              borderRadius: 'var(--radius-full)',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.82rem',
              fontWeight: 600,
              fontFamily: 'inherit',
              transition: 'all 0.25s',
              background: !isInbound ? 'var(--gradient-warm)' : 'transparent',
              color: !isInbound ? 'white' : 'var(--text-muted)',
              boxShadow: !isInbound ? '0 2px 8px rgba(245, 158, 11, 0.3)' : 'none',
            }}
          >
            خروج متریال
          </button>
          <button
            type="button"
            onClick={() => setFormData({...formData, transaction_type: 'IN', material: ''})}
            style={{
              padding: '0.45rem 1rem',
              borderRadius: 'var(--radius-full)',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.82rem',
              fontWeight: 600,
              fontFamily: 'inherit',
              transition: 'all 0.25s',
              background: isInbound ? 'var(--gradient-success)' : 'transparent',
              color: isInbound ? 'white' : 'var(--text-muted)',
              boxShadow: isInbound ? '0 2px 8px rgba(16, 185, 129, 0.3)' : 'none',
            }}
          >
            ورود متریال
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-2">

          <div className="form-group" style={{ gridColumn: 'span 2' }}>
            <label className="form-label" htmlFor="stock-material">کالا و مشخصات *</label>
            <Select inputId="stock-material" styles={selectStyles} isClearable
              placeholder="نام کالا، رسته یا مشخصات را جست‌وجو کنید"
              options={materialOptions}
              value={materialOptions.find(m => m.value === formData.material) || null}
              onChange={option => setFormData(prev => ({ ...prev, material: option?.value || '' }))}
              noOptionsMessage={() => 'برای تعریف کالا با دفتر فنی تماس بگیرید'} />
          </div>
          {isInbound ? (
            <>
              <div className="form-group">
                <label className="form-label">شماره بارنامه <span style={{color: 'red'}}>*</span></label>
                <input type="text" name="bill_of_lading" className="form-control" value={formData.bill_of_lading} onChange={handleChange} required />
              </div>
              <div className="form-group">
                <label className="form-label">اسکن عکس بارنامه</label>
                <ScanButton
                  label="اسکن عکس بارنامه"
                  scannedImage={scannedInbound}
                  onScan={() => {
                    setScannerTitle('اسکن عکس بارنامه');
                    setScannerTarget('inbound');
                    setScannerOpen(true);
                  }}
                  onRemove={() => setScannedInbound(null)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">مقدار / تعداد <span style={{color: 'red'}}>*</span></label>
                <input type="text" name="quantity" className="form-control" value={formatInputValue(formData.quantity)} onChange={handleChange} required />
              </div>
              <div className="form-group">
                <label className="form-label">تاریخ ثبت <span style={{color: 'red'}}>*</span></label>
                <JalaliDatePicker name="date" value={formData.date} onChange={handleChange} required />
              </div>
            </>
          ) : (
            <>
              {/* Outbound Fields */}
              <div className="form-group">
                <label className="form-label">تاریخ خروج</label>
                <JalaliDatePicker name="date" value={formData.date} onChange={handleChange} required />
              </div>
              
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label">پیمانکار <span style={{color: 'red'}}>*</span></label>
                <Select 
                  styles={selectStyles}
                  menuPortalTarget={document.body}
                  placeholder="انتخاب پیمانکار..."
                  isClearable
                  options={contractors.map(c => ({ value: c.id, label: `${c.first_name} ${c.last_name}` }))}
                  value={formData.contractor ? { value: formData.contractor, label: contractors.find(c => c.id === parseInt(formData.contractor))?.first_name + ' ' + contractors.find(c => c.id === parseInt(formData.contractor))?.last_name } : null}
                  onChange={selected => setFormData({...formData, contractor: selected ? selected.value : ''})}
                />
              </div>
              <div className="form-group">
                <label className="form-label">شماره قرارداد <span style={{color: 'red'}}>*</span></label>
                <input type="text" name="contract_number" className="form-control" value={formData.contract_number} onChange={handleChange} required />
              </div>
              <div className="form-group">
                <label className="form-label">موضوع قرارداد <span style={{color: 'red'}}>*</span></label>
                <input type="text" name="contract_subject" className="form-control" value={formData.contract_subject} onChange={handleChange} required />
              </div>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label">اسکن برگه خروج</label>
                <ScanButton
                  label="اسکن برگه خروج"
                  scannedImage={scannedOutbound}
                  onScan={() => {
                    setScannerTitle('اسکن برگه خروج');
                    setScannerTarget('outbound');
                    setScannerOpen(true);
                  }}
                  onRemove={() => setScannedOutbound(null)}
                />
              </div>

              {formData.material && (
                <div className="form-group">
                  <label className="form-label">مقدار / تعداد خروج <span style={{color: 'red'}}>*</span></label>
                  <input type="text" name="quantity" className="form-control" value={formatInputValue(formData.quantity)} onChange={handleChange} required />
                  {liveInventory !== null && formData.material && (
                    <div className="live-indicator live-success" style={{marginTop: '0.8rem'}}>
                      <span className="live-indicator-dot"></span>
                      موجودی فعلی انبار: {parseFloat(liveInventory).toLocaleString()}
                    </div>
                  )}
                </div>
              )}

            </>
          )}

        </div>

        <div style={{ marginTop: '1rem' }}>
          <button 
            type="submit" 
            className={isInbound ? 'btn btn-accent' : 'btn btn-primary'} 
            disabled={loading} 
            style={{ width: '100%', padding: '0.9rem', fontSize: '1rem' }}
          >
            {loading ? 'در حال ثبت...' : (
              <>{Icons.plus} ثبت تراکنش</>
            )}
          </button>
        </div>
      </form>
      {/* Document Scanner Modal */}
      <DocumentScanner
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title={scannerTitle}
        onSave={(imageData) => {
          if (scannerTarget === 'inbound') {
            setScannedInbound(imageData);
          } else {
            setScannedOutbound(imageData);
          }
        }}
      />
    </div>
  );
};

export default TransactionForm;
