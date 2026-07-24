import React, { useState, useRef } from 'react';
import { useToast } from '../../../contexts/ToastContext';

const ExcelExportModal = ({ isOpen, onClose, apiContractors, triggerExport }) => {
  const [excelContractorSearch, setExcelContractorSearch] = useState('');
  const [selectedExcelContractor, setSelectedExcelContractor] = useState(null);
  const [showExcelDropdown, setShowExcelDropdown] = useState(false);
  const { showToast } = useToast();
  const dropdownRef = useRef(null);

  if (!isOpen) return null;

  const handleDownloadExcel = () => {
    if (!selectedExcelContractor) {
      showToast('لطفاً یک پیمانکار انتخاب کنید', 'error');
      return;
    }

    triggerExport(
      'balance_excel',
      { contractor_id: selectedExcelContractor.id },
      `گزارش موازنه اکسل - ${selectedExcelContractor.first_name} ${selectedExcelContractor.last_name}`
    );
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-container animate-in"
        onClick={e => {
          e.stopPropagation();
          setShowExcelDropdown(false);
        }}
        style={{ maxWidth: '800px', width: '90%', height: '500px', display: 'flex', flexDirection: 'column' }}
      >
        <div className="modal-header">
          <h2>دانلود گزارش تفکیک پیمانکار</h2>
          <button className="modal-close-btn" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div className="form-group" onClick={e => e.stopPropagation()} style={{ position: 'relative' }}>
            <label className="form-label">انتخاب پیمانکار</label>
            <div className="searchable-dropdown" ref={dropdownRef} style={{ position: 'relative' }}>
              <input
                type="text"
                className="searchable-dropdown-input"
                placeholder="جستجوی نام پیمانکار..."
                value={excelContractorSearch}
                onChange={(e) => {
                  setExcelContractorSearch(e.target.value);
                  setShowExcelDropdown(true);
                  if (e.target.value === '') setSelectedExcelContractor(null);
                }}
                onFocus={() => setShowExcelDropdown(true)}
                style={{ paddingLeft: '2.5rem' }}
              />
              {excelContractorSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExcelContractor(null);
                    setExcelContractorSearch('');
                    setShowExcelDropdown(false);
                  }}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    fontSize: '1.1rem',
                    padding: '0.2rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 10
                  }}
                >
                  ✕
                </button>
              )}
              {showExcelDropdown && (
                <div className="searchable-dropdown-list">
                  {apiContractors
                    .filter(c => `${c.first_name} ${c.last_name}`.includes(excelContractorSearch))
                    .map(c => (
                      <div
                        key={c.id}
                        className={`searchable-dropdown-item ${selectedExcelContractor?.id === c.id ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedExcelContractor(c);
                          setExcelContractorSearch(`${c.first_name} ${c.last_name}`);
                          setShowExcelDropdown(false);
                        }}
                      >
                        {c.first_name} {c.last_name}
                      </div>
                    ))}
                  {apiContractors.filter(c => `${c.first_name} ${c.last_name}`.includes(excelContractorSearch)).length === 0 && (
                    <div className="searchable-dropdown-item" style={{ color: 'var(--text-dim)', textAlign: 'center' }}>پیمانکاری یافت نشد</div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="modal-footer" style={{ marginTop: 'auto' }}>
          <button className="btn btn-ghost" onClick={onClose}>انصراف</button>
          <button className="btn btn-excel" onClick={handleDownloadExcel}>دانلود گزارش</button>
        </div>
      </div>
    </div>
  );
};

export default ExcelExportModal;
