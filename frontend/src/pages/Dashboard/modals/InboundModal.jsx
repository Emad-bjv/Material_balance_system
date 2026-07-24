import React, { useState } from 'react';
import { useInboundSummary, useInboundDetails } from '../../../hooks/apiHooks';

const formatNum = (num) => {
  if (num === null || num === undefined || isNaN(num)) return '0';
  return Number(num).toLocaleString('en-US');
};

const InboundModal = ({ isOpen, onClose }) => {
  const [inboundSearchQuery, setInboundSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedMaterialGroup, setSelectedMaterialGroup] = useState(null);

  // Fetch Level 1 Summary using React Query hook
  const { data: summaryRes, isLoading: summaryLoading } = useInboundSummary(
    inboundSearchQuery,
    page,
    isOpen && !selectedMaterialGroup
  );

  // Fetch Level 2 Details using React Query hook
  const { data: detailsDataRes, isLoading: detailsLoading } = useInboundDetails(
    selectedMaterialGroup?.name,
    selectedMaterialGroup?.unit
  );

  const summaryData = summaryRes?.results || [];
  const detailsData = detailsDataRes || [];

  const handleGroupSelect = (group) => {
    setSelectedMaterialGroup(group);
  };

  const handleClose = () => {
    onClose();
    setInboundSearchQuery('');
    setSelectedMaterialGroup(null);
    setPage(1);
  };

  if (!isOpen) return null;

  return (
    <div className="luxury-modal-overlay" onClick={handleClose}>
      <div className="luxury-modal-container animate-in" onClick={e => e.stopPropagation()}>
        <div className="luxury-modal-header">
          <h3>خلاصه متریال‌های ورودی</h3>
          <button className="luxury-close-btn" onClick={handleClose}>
            ✕
          </button>
        </div>

        {!selectedMaterialGroup && (
          <div className="luxury-search-wrapper">
            <input
              type="text"
              className="luxury-search-input"
              placeholder="جستجوی متریال..."
              value={inboundSearchQuery}
              onChange={e => setInboundSearchQuery(e.target.value)}
            />
            <span className="luxury-search-icon">
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
          </div>
        )}

        <div className="luxury-modal-body" onScroll={handleScroll}>
          {selectedMaterialGroup ? (
            /* View 2: Detailed Sub-Page View */
            <div className="luxury-view-fade-in">
              <button className="luxury-back-btn" onClick={() => setSelectedMaterialGroup(null)}>
                <span className="luxury-back-icon">
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </span>
                بازگشت به لیست
              </button>

              <div className="luxury-details-list">
                {detailsLoading ? (
                  <div className="luxury-loading-state">
                    <div className="luxury-spinner"></div>
                    <span>در حال بارگذاری جزئیات ورودی‌ها...</span>
                  </div>
                ) : detailsData.length === 0 ? (
                  <div className="luxury-empty-state">
                    <span>هیچ متریال ورودی یافت نشد.</span>
                  </div>
                ) : (
                  detailsData.map((sub, idx) => (
                    <div key={sub.id || idx} className="luxury-sub-row animate-in">
                      <div className="luxury-sub-specs">
                        <span className="luxury-spec-badge">سایز: {sub.size || '—'}</span>
                        <span className="luxury-spec-badge">جنس: {sub.material_type || '—'}</span>
                        <span className="luxury-spec-badge">ضخامت: {sub.thickness || '—'}</span>
                      </div>
                      <div className="luxury-sub-values">
                        <div className="luxury-sub-value-item">
                          <span className="luxury-sub-value-label">ورودی:</span>
                          <span className="luxury-sub-value-qty">{formatNum(sub.total_in)}</span>
                          <span className="luxury-sub-value-unit">{sub.unit_display || sub.unit}</span>
                        </div>
                        <div className="luxury-sub-value-item">
                          <span className="luxury-sub-value-label">موجودی انبار:</span>
                          <span className="luxury-sub-value-qty" style={{ color: 'var(--accent)' }}>
                            {formatNum(sub.current_stock)}
                          </span>
                          <span className="luxury-sub-value-unit">{sub.unit_display || sub.unit}</span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            /* View 1: Main List View */
            <div className="luxury-view-fade-in">
              {summaryData.length === 0 && !summaryLoading ? (
                <div className="luxury-empty-state">
                  <span>هیچ متریال ورودی یافت نشد.</span>
                </div>
              ) : (
                <>
                  {summaryData.map((item, index) => (
                    <div
                      key={index}
                      className="luxury-material-row interactive"
                      onClick={() => handleGroupSelect(item)}
                    >
                      <div className="luxury-material-left">
                        <span className="luxury-material-name">{item.name}</span>
                      </div>
                      <div className="luxury-material-value-wrapper">
                        <span className="luxury-material-qty">{formatNum(item.total_in)}</span>
                        <span className="luxury-material-unit">{item.unit_display || item.unit}</span>
                      </div>
                    </div>
                  ))}
                  {summaryLoading && (
                    <div style={{ textAlign: 'center', padding: '1rem', display: 'flex', justifyContent: 'center' }}>
                      <div className="luxury-spinner" style={{ width: '20px', height: '20px', margin: '0' }}></div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default InboundModal;
