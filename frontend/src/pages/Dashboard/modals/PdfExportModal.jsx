import React, { useState, useRef } from 'react';
import JalaliDatePicker from '../../../components/JalaliDatePicker';
import api from '../../../services/api';

const PdfExportModal = ({ isOpen, onClose, apiContractors, apiMaterials, triggerExport }) => {
  const [pdfContractorSearch, setPdfContractorSearch] = useState('');
  const [selectedPdfContractors, setSelectedPdfContractors] = useState([]);
  const [showPdfContractorDropdown, setShowPdfContractorDropdown] = useState(false);

  const [pdfMaterialSearch, setPdfMaterialSearch] = useState('');
  const [selectedPdfMaterials, setSelectedPdfMaterials] = useState([]);
  const [showPdfMaterialDropdown, setShowPdfMaterialDropdown] = useState(false);
  const [pdfReceivedMaterialIds, setPdfReceivedMaterialIds] = useState(null);

  const [pdfFromDate, setPdfFromDate] = useState('');
  const [pdfToDate, setPdfToDate] = useState('');
  const [pdfStatus, setPdfStatus] = useState('');

  const pdfContractorDropdownRef = useRef(null);
  const pdfMaterialDropdownRef = useRef(null);

  if (!isOpen) return null;

  const updatePdfReceivedMaterials = async (contractorsList) => {
    if (!contractorsList || contractorsList.length === 0) {
      setPdfReceivedMaterialIds(null);
      return;
    }
    try {
      const promises = contractorsList.map(c => api.get(`contractors/${c.id}/received-materials/`));
      const results = await Promise.all(promises);
      const unionIds = Array.from(new Set(results.flatMap(res => res.data)));
      setPdfReceivedMaterialIds(unionIds);

      // Clean up selected materials that are not received by any of the remaining contractors
      setSelectedPdfMaterials(prev => prev.filter(m => unionIds.includes(m.id)));
    } catch (err) {
      console.error('Error fetching received materials', err);
      setPdfReceivedMaterialIds(null);
    }
  };

  const handleAddPdfContractor = async (contractor) => {
    if (selectedPdfContractors.some(c => c.id === contractor.id)) return;
    const updated = [...selectedPdfContractors, contractor];
    setSelectedPdfContractors(updated);
    setPdfContractorSearch('');
    updatePdfReceivedMaterials(updated);
  };

  const handleRemovePdfContractor = async (id) => {
    const updated = selectedPdfContractors.filter(c => c.id !== id);
    setSelectedPdfContractors(updated);
    updatePdfReceivedMaterials(updated);
  };

  const handleAddPdfMaterial = (material) => {
    if (selectedPdfMaterials.some(m => m.id === material.id)) return;
    setSelectedPdfMaterials([...selectedPdfMaterials, material]);
    setPdfMaterialSearch('');
  };

  const handleRemovePdfMaterial = (id) => {
    setSelectedPdfMaterials(selectedPdfMaterials.filter(m => m.id !== id));
  };

  const handleDownloadPdf = async () => {
    const selectedPdfContractorsList = selectedPdfContractors || [];
    const selectedPdfMaterialsList = selectedPdfMaterials || [];
    const hasFilters = selectedPdfContractorsList.length > 0 || selectedPdfMaterialsList.length > 0 || pdfFromDate || pdfToDate || pdfStatus;

    if (!hasFilters) {
      triggerExport('global_pdf', {}, 'گزارش موازنه کل (PDF)');
      onClose();
      return;
    }

    const options = {};
    if (selectedPdfContractorsList.length > 0) {
      options.contractor_ids = selectedPdfContractorsList.map(c => c.id).join(',');
    }
    if (selectedPdfMaterialsList.length > 0) {
      options.material_ids = selectedPdfMaterialsList.map(m => m.id).join(',');
    }
    if (pdfFromDate) options.from_date = pdfFromDate;
    if (pdfToDate) options.to_date = pdfToDate;
    if (pdfStatus) options.status = pdfStatus;

    triggerExport('balance_pdf', options, 'گزارش موازنه فیلتر شده (PDF)');
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-container animate-in"
        onClick={e => {
          e.stopPropagation();
          setShowPdfContractorDropdown(false);
          setShowPdfMaterialDropdown(false);
        }}
        style={{ maxWidth: '1000px', width: '90%', display: 'flex', flexDirection: 'column' }}
      >
        <div className="modal-header">
          <h2>تولید فایل PDF موازنه</h2>
          <button className="modal-close-btn" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div className="grid grid-cols-2" style={{ gap: '1rem', marginBottom: '1rem' }}>
            <div className="form-group">
              <label className="form-label">از تاریخ (اختیاری)</label>
              <JalaliDatePicker
                name="from_date"
                value={pdfFromDate}
                onChange={e => setPdfFromDate(e.target.value)}
                placeholder="انتخاب از تاریخ..."
              />
            </div>
            <div className="form-group">
              <label className="form-label">تا تاریخ (اختیاری)</label>
              <JalaliDatePicker
                name="to_date"
                value={pdfToDate}
                onChange={e => setPdfToDate(e.target.value)}
                placeholder="انتخاب تا تاریخ..."
              />
            </div>
          </div>

          <div className="form-group" onClick={e => e.stopPropagation()} style={{ position: 'relative' }}>
            <label className="form-label">انتخاب پیمانکار (اختیاری)</label>
            <div className="searchable-dropdown" ref={pdfContractorDropdownRef} style={{ position: 'relative' }}>
              <input
                type="text"
                className="searchable-dropdown-input"
                placeholder="جستجو و انتخاب پیمانکاران..."
                value={pdfContractorSearch}
                onChange={(e) => {
                  setPdfContractorSearch(e.target.value);
                  setShowPdfContractorDropdown(true);
                }}
                onFocus={() => setShowPdfContractorDropdown(true)}
                style={{ paddingLeft: '2.5rem' }}
              />
              {pdfContractorSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setPdfContractorSearch('');
                    setShowPdfContractorDropdown(false);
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
              {showPdfContractorDropdown && (
                <div className="searchable-dropdown-list">
                  {apiContractors
                    .filter(c => `${c.first_name} ${c.last_name}`.includes(pdfContractorSearch))
                    .map(c => {
                      const isSelected = selectedPdfContractors.some(selected => selected.id === c.id);
                      return (
                        <div
                          key={c.id}
                          className={`searchable-dropdown-item ${isSelected ? 'disabled' : ''}`}
                          onClick={() => {
                            if (isSelected) return;
                            handleAddPdfContractor(c);
                            setShowPdfContractorDropdown(false);
                          }}
                        >
                          {c.first_name} {c.last_name}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
            {selectedPdfContractors.length > 0 && (
              <div className="selected-chips-container">
                {selectedPdfContractors.map(c => (
                  <div key={c.id} className="selected-chip">
                    <span>{c.first_name} {c.last_name}</span>
                    <button
                      type="button"
                      className="selected-chip-remove"
                      onClick={() => handleRemovePdfContractor(c.id)}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="form-group" onClick={e => e.stopPropagation()} style={{ position: 'relative' }}>
            <label className="form-label">انتخاب متریال (اختیاری)</label>
            <div className="searchable-dropdown" ref={pdfMaterialDropdownRef} style={{ position: 'relative' }}>
              <input
                type="text"
                className="searchable-dropdown-input"
                placeholder="جستجو و انتخاب متریال‌ها..."
                value={pdfMaterialSearch}
                onChange={(e) => {
                  setPdfMaterialSearch(e.target.value);
                  setShowPdfMaterialDropdown(true);
                }}
                onFocus={() => setShowPdfMaterialDropdown(true)}
                style={{ paddingLeft: '2.5rem' }}
              />
              {pdfMaterialSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setPdfMaterialSearch('');
                    setShowPdfMaterialDropdown(false);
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
              {showPdfMaterialDropdown && (
                <div className="searchable-dropdown-list">
                  {apiMaterials
                    .filter(m => {
                      if (pdfReceivedMaterialIds && !pdfReceivedMaterialIds.includes(m.id)) return false;
                      const query = pdfMaterialSearch.toLowerCase();
                      return m.name.toLowerCase().includes(query) ||
                        (m.size && m.size.toLowerCase().includes(query)) ||
                        (m.thickness && m.thickness.toLowerCase().includes(query)) ||
                        (m.material_type && m.material_type.toLowerCase().includes(query));
                    })
                    .map(m => {
                      const specs = [m.size, m.thickness, m.material_type].filter(Boolean).join(' / ');
                      const isSelected = selectedPdfMaterials.some(selected => selected.id === m.id);
                      return (
                        <div
                          key={m.id}
                          className={`searchable-dropdown-item ${isSelected ? 'disabled' : ''}`}
                          onClick={() => {
                            if (isSelected) return;
                            handleAddPdfMaterial(m);
                            setShowPdfMaterialDropdown(false);
                          }}
                        >
                          {m.name} {specs && <small style={{ color: 'var(--text-dim)', marginRight: '4px' }}>({specs})</small>} <small style={{ color: 'var(--text-dim)' }}>({m.unit_display || m.unit})</small>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
            {selectedPdfMaterials.length > 0 && (
              <div className="selected-chips-container">
                {selectedPdfMaterials.map(m => {
                  const specs = [m.size, m.thickness, m.material_type].filter(Boolean).join(' / ');
                  const tagLabel = specs ? `${m.name} (${specs})` : m.name;
                  return (
                    <div key={m.id} className="selected-chip">
                      <span>{tagLabel}</span>
                      <button
                        type="button"
                        className="selected-chip-remove"
                        onClick={() => handleRemovePdfMaterial(m.id)}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">وضعیت موازنه (اختیاری)</label>
            <select className="form-control" value={pdfStatus} onChange={e => setPdfStatus(e.target.value)}>
              <option value="">همه وضعیت‌ها</option>
              <option value="debtor">بدهکار (مازاد دریافت)</option>
              <option value="creditor">بستانکار (کسری)</option>
              <option value="under_review">در حال بررسی توسط دفتر فنی</option>
              <option value="cleared">تسویه</option>
            </select>
          </div>

        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>انصراف</button>
          <button className="btn btn-pdf" onClick={handleDownloadPdf}>تولید فایل PDF</button>
        </div>
      </div>
    </div>
  );
};

export default PdfExportModal;
