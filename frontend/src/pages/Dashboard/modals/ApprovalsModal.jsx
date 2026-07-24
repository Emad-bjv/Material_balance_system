import React, { useState } from 'react';
import { useApprovalsSummary } from '../../../hooks/apiHooks';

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

const ApprovalsModal = ({ isOpen, onClose }) => {
  const [approvalsSearchQuery, setApprovalsSearchQuery] = useState('');
  const [selectedApprovalsContractor, setSelectedApprovalsContractor] = useState(null);
  const [selectedApprovalsMaterial, setSelectedApprovalsMaterial] = useState(null);

  const { data: approvalsData, isLoading: approvalsLoading } = useApprovalsSummary(isOpen);

  const handleClose = () => {
    onClose();
    setApprovalsSearchQuery('');
    setSelectedApprovalsContractor(null);
    setSelectedApprovalsMaterial(null);
  };

  if (!isOpen) return null;

  const getApprovalsContractorsLevel1 = () => {
    if (!approvalsData) return [];
    const grouped = {};
    approvalsData.forEach(item => {
      const apprQty = Number(item.total_approved || 0);
      if (apprQty <= 0) return;
      const contractorId = item.contractor_id;
      const contractorName = item.contractor_name || '';
      const unit = item.unit || '';

      const key = `${contractorId}`;
      if (!grouped[key]) {
        grouped[key] = {
          contractor_id: contractorId,
          contractor_name: contractorName,
          units: {}
        };
      }
      if (!grouped[key].units[unit]) {
        grouped[key].units[unit] = 0;
      }
      grouped[key].units[unit] += apprQty;
    });
    return Object.values(grouped)
      .filter(item => item.contractor_name.toLowerCase().includes(approvalsSearchQuery.toLowerCase()))
      .sort((a, b) => a.contractor_name.localeCompare(b.contractor_name, 'fa'));
  };

  const getApprovalsMaterialsLevel2 = () => {
    if (!approvalsData || !selectedApprovalsContractor) return [];
    const grouped = {};
    approvalsData.forEach(item => {
      if (item.contractor_id !== selectedApprovalsContractor.contractor_id) return;

      const materialId = item.material_id;
      const materialName = item.material_name || '';
      const unit = item.unit || '';
      const deliveredQty = Number(item.total_delivered || 0);
      const approvedQty = Number(item.total_approved || 0);

      const key = `${materialId}__${unit}`;
      if (!grouped[key]) {
        grouped[key] = {
          material_id: materialId,
          name: materialName,
          unit: unit,
          total_delivered: 0,
          total_approved: 0
        };
      }
      grouped[key].total_delivered += deliveredQty;
      grouped[key].total_approved += approvedQty;
    });
    return Object.values(grouped)
      .filter(item => item.name.toLowerCase().includes(approvalsSearchQuery.toLowerCase()))
      .sort((a, b) => b.total_approved - a.total_approved);
  };

  const getApprovalsSpecsLevel3 = () => {
    if (!approvalsData || !selectedApprovalsContractor || !selectedApprovalsMaterial) return [];
    return approvalsData.filter(item => {
      return item.contractor_id === selectedApprovalsContractor.contractor_id &&
        item.material_id === selectedApprovalsMaterial.material_id &&
        item.unit === selectedApprovalsMaterial.unit &&
        (Number(item.total_delivered || 0) > 0 || Number(item.total_approved || 0) > 0);
    });
  };

  return (
    <div className="luxury-modal-overlay" onClick={handleClose}>
      <div className="luxury-modal-container animate-in" onClick={e => e.stopPropagation()}>
        <div className="luxury-modal-header">
          <h3>تاییدیه دفتر فنی</h3>
          <button className="luxury-close-btn" onClick={handleClose}>
            ✕
          </button>
        </div>

        {/* Breadcrumbs Navigation */}
        {(selectedApprovalsContractor || selectedApprovalsMaterial) && (
          <div className="luxury-breadcrumb">
            <span
              className="luxury-breadcrumb-item"
              onClick={() => {
                setSelectedApprovalsContractor(null);
                setSelectedApprovalsMaterial(null);
                setApprovalsSearchQuery('');
              }}
            >
              لیست پیمانکاران
            </span>
            {selectedApprovalsContractor && (
              <>
                <span className="luxury-breadcrumb-separator">←</span>
                <span
                  className={`luxury-breadcrumb-item ${!selectedApprovalsMaterial ? 'active' : ''}`}
                  onClick={() => {
                    if (selectedApprovalsMaterial) {
                      setSelectedApprovalsMaterial(null);
                      setApprovalsSearchQuery('');
                    }
                  }}
                >
                  {selectedApprovalsContractor.contractor_name}
                </span>
              </>
            )}
            {selectedApprovalsMaterial && (
              <>
                <span className="luxury-breadcrumb-separator">←</span>
                <span className="luxury-breadcrumb-item active">
                  {selectedApprovalsMaterial.name}
                </span>
              </>
            )}
          </div>
        )}

        {/* Search Wrapper: Level 1 and Level 2 */}
        {!selectedApprovalsMaterial && (
          <div className="luxury-search-wrapper">
            <input
              type="text"
              className="luxury-search-input"
              placeholder={!selectedApprovalsContractor ? "جستجوی پیمانکار..." : "جستجوی متریال..."}
              value={approvalsSearchQuery}
              onChange={e => setApprovalsSearchQuery(e.target.value)}
            />
            <span className="luxury-search-icon">
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
          </div>
        )}

        <div className="luxury-modal-body">
          {approvalsLoading ? (
            <div className="luxury-loading-state">
              <div className="luxury-spinner"></div>
              <span>در حال بارگذاری اطلاعات تاییدیه‌ها...</span>
            </div>
          ) : !selectedApprovalsContractor ? (
            /* Level 1: List of Contractors with Approvals */
            <div className="luxury-view-slide-in">
              {getApprovalsContractorsLevel1().length === 0 ? (
                <div className="luxury-empty-state">
                  <span>هیچ پیمانکاری با تاییدیه دفتر فنی یافت نشد.</span>
                </div>
              ) : (
                getApprovalsContractorsLevel1().map((item, index) => (
                  <div
                    key={index}
                    className="luxury-material-row interactive"
                    onClick={() => {
                      setSelectedApprovalsContractor(item);
                      setApprovalsSearchQuery('');
                    }}
                  >
                    <div className="luxury-material-left" style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                      <span className="luxury-material-name">{item.contractor_name}</span>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        <span>تایید شده:</span>
                        {Object.entries(item.units).map(([unit, val]) => (
                          <span key={unit} style={{ color: 'var(--success)', fontWeight: 600 }}>
                            {formatNum(val)} {UNIT_LABELS[unit] || unit}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : !selectedApprovalsMaterial ? (
            /* Level 2: List of Materials for Selected Contractor */
            <div className="luxury-view-slide-in">
              <button
                className="luxury-back-btn"
                onClick={() => {
                  setSelectedApprovalsContractor(null);
                  setApprovalsSearchQuery('');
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
                  پیمانکار: {selectedApprovalsContractor.contractor_name}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  لیست متریال‌های تحویلی و تایید شده:
                </div>
              </div>

              {getApprovalsMaterialsLevel2().length === 0 ? (
                <div className="luxury-empty-state">
                  <span>هیچ متریالی یافت نشد.</span>
                </div>
              ) : (
                getApprovalsMaterialsLevel2().map((item, index) => (
                  <div
                    key={index}
                    className="luxury-material-row interactive"
                    onClick={() => {
                      setSelectedApprovalsMaterial(item);
                      setApprovalsSearchQuery('');
                    }}
                  >
                    <div className="luxury-material-left">
                      <span className="luxury-material-name">{item.name}</span>
                    </div>
                    <div className="luxury-material-value-wrapper" style={{ gap: '1rem' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.1rem' }}>
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>تحویلی</span>
                        <span className="luxury-material-qty" style={{ color: 'var(--warning)', fontSize: '1rem' }}>
                          {formatNum(item.total_delivered)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.1rem' }}>
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>تایید شده</span>
                        <span className="luxury-material-qty" style={{ color: 'var(--success)', fontSize: '1rem' }}>
                          {formatNum(item.total_approved)}
                        </span>
                      </div>
                      <span className="luxury-material-unit" style={{ alignSelf: 'center' }}>
                        {UNIT_LABELS[item.unit] || item.unit}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            /* Level 3: Tech Specs Variations */
            <div className="luxury-view-slide-in">
              <button
                className="luxury-back-btn"
                onClick={() => {
                  setSelectedApprovalsMaterial(null);
                  setApprovalsSearchQuery('');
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
                  پیمانکار: {selectedApprovalsContractor.contractor_name}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  متریال: {selectedApprovalsMaterial.name} ({UNIT_LABELS[selectedApprovalsMaterial.unit] || selectedApprovalsMaterial.unit})
                </div>
              </div>

              <div className="luxury-details-list">
                {getApprovalsSpecsLevel3().length === 0 ? (
                  <div className="luxury-empty-state">
                    <span>هیچ جزئیاتی یافت نشد.</span>
                  </div>
                ) : (
                  getApprovalsSpecsLevel3().map((sub, idx) => (
                    <div key={idx} className="luxury-sub-row animate-in">
                      <div className="luxury-sub-specs">
                        <span className="luxury-spec-badge">سایز: {sub.size || '—'}</span>
                        <span className="luxury-spec-badge">جنس: {sub.material_type || '—'}</span>
                        <span className="luxury-spec-badge">ضخامت: {sub.thickness || '—'}</span>
                      </div>
                      <div className="luxury-sub-values" style={{ gap: '1.5rem' }}>
                        <div className="luxury-sub-value-item">
                          <span className="luxury-sub-value-label">تحویلی:</span>
                          <span className="luxury-sub-value-qty" style={{ color: 'var(--warning)', fontSize: '0.92rem' }}>
                            {formatNum(sub.total_delivered)}
                          </span>
                          <span className="luxury-sub-value-unit">{UNIT_LABELS[sub.unit] || sub.unit}</span>
                        </div>
                        <div className="luxury-sub-value-item">
                          <span className="luxury-sub-value-label">تایید شده:</span>
                          <span className="luxury-sub-value-qty" style={{ color: 'var(--success)', fontSize: '0.92rem' }}>
                            {formatNum(sub.total_approved)}
                          </span>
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

export default ApprovalsModal;
