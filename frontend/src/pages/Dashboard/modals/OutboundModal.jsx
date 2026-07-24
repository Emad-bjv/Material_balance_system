import React, { useState } from 'react';
import { useOutboundSummary } from '../../../hooks/apiHooks';

const formatNum = (num) => {
  if (num === null || num === undefined || isNaN(num)) return '0';
  return Number(num).toLocaleString('en-US');
};

const UNIT_LABELS = {
  KG: 'کیلوگرم',
  M: 'متر',
  SQM: 'متر مربع',
  PCS: 'عدد',
};

const OutboundModal = ({ isOpen, onClose }) => {
  const [outboundSearchQuery, setOutboundSearchQuery] = useState('');
  const [selectedOutboundMaterial, setSelectedOutboundMaterial] = useState(null);
  const [selectedOutboundContractor, setSelectedOutboundContractor] = useState(null);

  const { data: outboundData, isLoading: outboundLoading } = useOutboundSummary(isOpen);

  const handleClose = () => {
    onClose();
    setOutboundSearchQuery('');
    setSelectedOutboundMaterial(null);
    setSelectedOutboundContractor(null);
  };

  if (!isOpen) return null;

  const getOutboundMaterialsLevel1 = () => {
    if (!outboundData) return [];
    const grouped = {};
    outboundData.forEach(item => {
      const totalQty = Number(item.total_qty || 0);
      if (totalQty <= 0) return;
      const materialName = item.material_name || '';
      const unit = item.unit || '';
      const key = `${materialName}__${unit}`;
      if (!grouped[key]) {
        grouped[key] = {
          name: materialName,
          unit: unit,
          total_qty: 0
        };
      }
      grouped[key].total_qty += totalQty;
    });
    return Object.values(grouped)
      .filter(item => item.name.toLowerCase().includes(outboundSearchQuery.toLowerCase()))
      .sort((a, b) => b.total_qty - a.total_qty);
  };

  const getOutboundContractorsLevel2 = () => {
    if (!outboundData || !selectedOutboundMaterial) return [];
    const grouped = {};
    outboundData.forEach(item => {
      const totalQty = Number(item.total_qty || 0);
      if (totalQty <= 0) return;
      if (item.material_name !== selectedOutboundMaterial.name || item.unit !== selectedOutboundMaterial.unit) return;

      const contractorId = item.contractor_id;
      const contractorName = item.contractor_name || '';
      const key = `${contractorId}`;
      if (!grouped[key]) {
        grouped[key] = {
          contractor_id: contractorId,
          contractor_name: contractorName,
          total_qty: 0
        };
      }
      grouped[key].total_qty += totalQty;
    });
    return Object.values(grouped)
      .filter(item => item.contractor_name.toLowerCase().includes(outboundSearchQuery.toLowerCase()))
      .sort((a, b) => b.total_qty - a.total_qty);
  };

  const getOutboundSpecsLevel3 = () => {
    if (!outboundData || !selectedOutboundMaterial || !selectedOutboundContractor) return [];
    return outboundData.filter(item => {
      return item.material_name === selectedOutboundMaterial.name &&
        item.unit === selectedOutboundMaterial.unit &&
        item.contractor_id === selectedOutboundContractor.contractor_id &&
        Number(item.total_qty || 0) > 0;
    });
  };

  return (
    <div className="luxury-modal-overlay" onClick={handleClose}>
      <div className="luxury-modal-container animate-in" onClick={e => e.stopPropagation()}>
        <div className="luxury-modal-header">
          <h3>خلاصه متریال‌های خروجی</h3>
          <button className="luxury-close-btn" onClick={handleClose}>
            ✕
          </button>
        </div>

        {/* Breadcrumbs Navigation */}
        {(selectedOutboundMaterial || selectedOutboundContractor) && (
          <div className="luxury-breadcrumb">
            <span
              className="luxury-breadcrumb-item"
              onClick={() => {
                setSelectedOutboundMaterial(null);
                setSelectedOutboundContractor(null);
                setOutboundSearchQuery('');
              }}
            >
              لیست متریال‌ها
            </span>
            {selectedOutboundMaterial && (
              <>
                <span className="luxury-breadcrumb-separator">←</span>
                <span
                  className={`luxury-breadcrumb-item ${!selectedOutboundContractor ? 'active' : ''}`}
                  onClick={() => {
                    if (selectedOutboundContractor) {
                      setSelectedOutboundContractor(null);
                      setOutboundSearchQuery('');
                    }
                  }}
                >
                  {selectedOutboundMaterial.name}
                </span>
              </>
            )}
            {selectedOutboundContractor && (
              <>
                <span className="luxury-breadcrumb-separator">←</span>
                <span className="luxury-breadcrumb-item active">
                  {selectedOutboundContractor.contractor_name}
                </span>
              </>
            )}
          </div>
        )}

        {/* Search Wrapper: Level 1 and Level 2 */}
        {!selectedOutboundContractor && (
          <div className="luxury-search-wrapper">
            <input
              type="text"
              className="luxury-search-input"
              placeholder={!selectedOutboundMaterial ? "جستجوی متریال..." : "جستجوی پیمانکار..."}
              value={outboundSearchQuery}
              onChange={e => setOutboundSearchQuery(e.target.value)}
            />
            <span className="luxury-search-icon">
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
          </div>
        )}

        <div className="luxury-modal-body">
          {outboundLoading ? (
            <div className="luxury-loading-state">
              <div className="luxury-spinner"></div>
              <span>در حال بارگذاری جزئیات خروجی‌ها...</span>
            </div>
          ) : !selectedOutboundMaterial ? (
            /* Level 1: List of Grouped Outbound Materials */
            <div className="luxury-view-slide-in">
              {getOutboundMaterialsLevel1().length === 0 ? (
                <div className="luxury-empty-state">
                  <span>هیچ متریال خروجی یافت نشد.</span>
                </div>
              ) : (
                getOutboundMaterialsLevel1().map((item, index) => (
                  <div
                    key={index}
                    className="luxury-material-row interactive"
                    onClick={() => {
                      setSelectedOutboundMaterial(item);
                      setOutboundSearchQuery('');
                    }}
                  >
                    <div className="luxury-material-left">
                      <span className="luxury-material-name">{item.name}</span>
                    </div>
                    <div className="luxury-material-value-wrapper">
                      <span className="luxury-material-qty" style={{ color: 'var(--warning)' }}>{formatNum(item.total_qty)}</span>
                      <span className="luxury-material-unit">{UNIT_LABELS[item.unit] || item.unit}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : !selectedOutboundContractor ? (
            /* Level 2: List of Contractors who received the selected Material */
            <div className="luxury-view-slide-in">
              <button
                className="luxury-back-btn"
                onClick={() => {
                  setSelectedOutboundMaterial(null);
                  setOutboundSearchQuery('');
                }}
              >
                <span className="luxury-back-icon">
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </span>
                بازگشت به لیست متریال‌ها
              </button>

              <div className="luxury-detail-subtitle">
                <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                  متریال انتخاب شده: {selectedOutboundMaterial.name}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  لیست پیمانکارانی که این متریال را تحویل گرفته‌اند:
                </div>
              </div>

              {getOutboundContractorsLevel2().length === 0 ? (
                <div className="luxury-empty-state">
                  <span>هیچ پیمانکاری یافت نشد.</span>
                </div>
              ) : (
                getOutboundContractorsLevel2().map((item, index) => (
                  <div
                    key={index}
                    className="luxury-material-row interactive"
                    onClick={() => {
                      setSelectedOutboundContractor(item);
                      setOutboundSearchQuery('');
                    }}
                  >
                    <div className="luxury-material-left">
                      <span className="luxury-material-name">{item.contractor_name}</span>
                    </div>
                    <div className="luxury-material-value-wrapper">
                      <span className="luxury-material-qty" style={{ color: 'var(--warning)' }}>{formatNum(item.total_qty)}</span>
                      <span className="luxury-material-unit">{UNIT_LABELS[selectedOutboundMaterial.unit] || selectedOutboundMaterial.unit}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            /* Level 3: Detailed Tech Specs variation for selected Contractor & Material */
            <div className="luxury-view-slide-in">
              <button
                className="luxury-back-btn"
                onClick={() => {
                  setSelectedOutboundContractor(null);
                  setOutboundSearchQuery('');
                }}
              >
                <span className="luxury-back-icon">
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </span>
                بازگشت به لیست پیمانکاران
              </button>

              <div className="luxury-detail-subtitle">
                <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                  پیمانکار: {selectedOutboundContractor.contractor_name}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  متریال: {selectedOutboundMaterial.name} ({UNIT_LABELS[selectedOutboundMaterial.unit] || selectedOutboundMaterial.unit})
                </div>
              </div>

              <div className="luxury-details-list">
                {getOutboundSpecsLevel3().length === 0 ? (
                  <div className="luxury-empty-state">
                    <span>هیچ جزئیات تراکنشی یافت نشد.</span>
                  </div>
                ) : (
                  getOutboundSpecsLevel3().map((sub, idx) => (
                    <div key={idx} className="luxury-sub-row animate-in">
                      <div className="luxury-sub-specs">
                        <span className="luxury-spec-badge">سایز: {sub.size || '—'}</span>
                        <span className="luxury-spec-badge">جنس: {sub.material_type || '—'}</span>
                        <span className="luxury-spec-badge">ضخامت: {sub.thickness || '—'}</span>
                      </div>
                      <div className="luxury-sub-values">
                        <div className="luxury-sub-value-item">
                          <span className="luxury-sub-value-label">تحویل شده:</span>
                          <span className="luxury-sub-value-qty" style={{ color: 'var(--warning)' }}>{formatNum(sub.total_qty)}</span>
                          <span className="luxury-sub-value-unit">{UNIT_LABELS[sub.unit] || sub.unit}</span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OutboundModal;
