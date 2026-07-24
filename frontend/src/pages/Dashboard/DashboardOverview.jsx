import React, { useState } from 'react';
import { useDownloadManager } from '../../contexts/DownloadContext';
import { useDashboardData, useContractors, useMaterials } from '../../hooks/apiHooks';
import { Skeleton } from '../../components/Skeleton';
import BalanceModal from './BalanceModal';
import GlobalBalanceTable from '../../components/GlobalBalanceTable';
import DashboardCharts from '../../components/DashboardCharts/DashboardCharts';
import ExcelExportModal from './modals/ExcelExportModal';
import PdfExportModal from './modals/PdfExportModal';
import InboundModal from './modals/InboundModal';
import OutboundModal from './modals/OutboundModal';
import ApprovalsModal from './modals/ApprovalsModal';

/* ─── Formatter Helper ────────────────────────────────────────── */
const formatNum = (num) => {
  if (num === null || num === undefined || isNaN(num)) return '0';
  return Number(num).toLocaleString('en-US');
};

/* ─── SVG Icons ──────────────────────────────────────────────── */
const StatIcons = {
  inbound: (
    <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
    </svg>
  ),
  outbound: (
    <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
    </svg>
  ),
  approved: (
    <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0 1 12 2.944a11.955 11.955 0 0 1-8.618 3.04A12.02 12.02 0 0 0 3 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
    </svg>
  ),
  balance: (
    <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 0 0 6.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 0 0 6.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3" />
    </svg>
  ),
  download: (
    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5.586a1 1 0 0 1 .707.293l5.414 5.414a1 1 0 0 1 .293.707V19a2 2 0 0 1-2 2z" />
    </svg>
  ),
  pdf: (
    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
      <polyline points="14 2 14 8 20 8"></polyline>
      <line x1="16" y1="13" x2="8" y2="13"></line>
      <line x1="16" y1="17" x2="8" y2="17"></line>
      <polyline points="10 9 9 9 8 9"></polyline>
    </svg>
  ),
};

const UNIT_LABELS = {
  KG: 'کیلوگرم',
  M: 'متر',
  SQM: 'متر مربع',
  PCS: 'عدد',
};

/* ─── Main Dashboard Component ───────────────────────────────── */
const DashboardOverview = () => {
  const { data, isLoading: loading } = useDashboardData();
  const { data: contractorsData } = useContractors();
  const { data: materialsData } = useMaterials();

  // Modal Open States
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [isInboundModalOpen, setIsInboundModalOpen] = useState(false);
  const [isOutboundModalOpen, setIsOutboundModalOpen] = useState(false);
  const [isApprovalsModalOpen, setIsApprovalsModalOpen] = useState(false);
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);

  const apiContractors = contractorsData?.results || contractorsData || [];
  const apiMaterials = materialsData?.results || materialsData || [];

  const { triggerExport } = useDownloadManager();

  const downloadReport = async (type = 'global') => {
    if (type === 'global') {
      triggerExport('global_excel', {}, 'گزارش موازنه کل (اکسل)');
    } else {
      setIsExcelModalOpen(true);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: '1200px', margin: '0 auto', paddingTop: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2rem' }}>
          <div>
            <Skeleton width="180px" height="32px" style={{ marginBottom: '8px' }} />
            <Skeleton width="300px" height="18px" />
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <Skeleton width="120px" height="40px" />
            <Skeleton width="120px" height="40px" />
            <Skeleton width="120px" height="40px" />
          </div>
        </div>
        <div className="glass-panel" style={{ padding: '2rem', height: '300px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ color: 'var(--text-dim)' }}>در حال بارگذاری اطلاعات...</div>
        </div>
      </div>
    );
  }


  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div className="page-header" style={{ marginBottom: '2rem' }}>
        <div>
          <h1 className="page-title">داشبورد مدیریتی موازنه متریال</h1>
          <p className="page-subtitle">ورودی‌های انبار، خروجی به پیمانکاران و تاییدیه‌های دفتر فنی</p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => downloadReport('global')}>
            {StatIcons.download}
            <span>موازنه کل (اکسل)</span>
          </button>

          <button className="btn btn-excel" onClick={() => setIsExcelModalOpen(true)}>
            {StatIcons.download}
            <span>گزارش پیمانکار (اکسل)</span>
          </button>

          <button className="btn btn-pdf" onClick={() => setIsPdfModalOpen(true)}>
            {StatIcons.pdf}
            <span>خروجی PDF</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="dashboard-kpi-grid animate-in" style={{ flexShrink: 0 }}>
        <div className="kpi-card glow-primary interactive" onClick={() => setIsInboundModalOpen(true)}>
          <div className="kpi-card-header">
            <span className="kpi-card-title">ورودی انبار</span>
            <div className="kpi-card-icon">
              {StatIcons.inbound}
            </div>
          </div>
        </div>

        <div className="kpi-card glow-warning interactive" onClick={() => setIsOutboundModalOpen(true)}>
          <div className="kpi-card-header">
            <span className="kpi-card-title">خروجی انبار</span>
            <div className="kpi-card-icon">
              {StatIcons.outbound}
            </div>
          </div>
        </div>

        <div className="kpi-card glow-success interactive" onClick={() => setIsApprovalsModalOpen(true)}>
          <div className="kpi-card-header">
            <span className="kpi-card-title">تاییدیه دفتر فنی</span>
            <div className="kpi-card-icon">
              {StatIcons.approved}
            </div>
          </div>
        </div>

        <div className="kpi-card glow-warning interactive" onClick={() => setIsBalanceModalOpen(true)}>
          <div className="kpi-card-header">
            <span className="kpi-card-title">موازنه کل</span>
            <div className="kpi-card-icon">
              {StatIcons.balance}
            </div>
          </div>
        </div>
      </div>

      {/* Advanced Interactive Charts */}
      <DashboardCharts />

      {/* Main Global Material Balance Table */}
      <GlobalBalanceTable />

      {/* Modals */}
      <BalanceModal
        isOpen={isBalanceModalOpen}
        onClose={() => setIsBalanceModalOpen(false)}
        contractorsSummary={data?.contractors}
      />

      <ExcelExportModal
        isOpen={isExcelModalOpen}
        onClose={() => setIsExcelModalOpen(false)}
        apiContractors={apiContractors}
        triggerExport={triggerExport}
      />

      <PdfExportModal
        isOpen={isPdfModalOpen}
        onClose={() => setIsPdfModalOpen(false)}
        apiContractors={apiContractors}
        apiMaterials={apiMaterials}
        triggerExport={triggerExport}
      />

      <InboundModal
        isOpen={isInboundModalOpen}
        onClose={() => setIsInboundModalOpen(false)}
      />

      <OutboundModal
        isOpen={isOutboundModalOpen}
        onClose={() => setIsOutboundModalOpen(false)}
      />

      <ApprovalsModal
        isOpen={isApprovalsModalOpen}
        onClose={() => setIsApprovalsModalOpen(false)}
      />
    </div>
  );
};

export default DashboardOverview;
