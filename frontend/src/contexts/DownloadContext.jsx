import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AuthContext } from './AuthContext';
import api from '../services/api';
import { useToast } from './ToastContext';

const DownloadContext = createContext(null);

const active = task => ['PROCESSING', 'PENDING'].includes(task.status);
const remote = task => !task.id.startsWith('local_');

export const DownloadProvider = ({ children }) => {
  const { user } = useContext(AuthContext);
  return <UserDownloads key={user?.id || 'guest'} user={user}>{children}</UserDownloads>;
};

function TaskMonitor({ id, onUpdate }) {
  const callback = useRef(onUpdate);
  callback.current = onUpdate;
  useEffect(() => {
    let stopped = false;
    let socket;
    let polling = false;
    const publish = data => {
      if (!stopped) callback.current(id, data);
    };
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        const res = await api.get('balance/export-status/' + id + '/');
        publish(res.data);
      } catch (err) {
        if ([403, 404].includes(err.response?.status)) {
          publish({ status: 'FAILURE', error_message: 'گزارش در دسترس نیست.' });
        }
      } finally {
        polling = false;
      }
    };
    const url = new URL(api.defaults.baseURL, window.location.origin);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.pathname = url.pathname.replace(/\/api\/?$/, '') + '/ws/tasks/' + id + '/';
    url.searchParams.set('token', localStorage.getItem('access_token') || '');
    try {
      socket = new WebSocket(url);
      socket.onmessage = event => publish(JSON.parse(event.data));
      socket.onclose = () => { if (!stopped) poll(); };
    } catch {
      // HTTP polling below also works without WebSocket support.
    }
    poll();
    const interval = setInterval(poll, 5000);
    return () => {
      stopped = true;
      clearInterval(interval);
      socket?.close();
    };
  }, [id]);
  return null;
}

const UserDownloads = ({ children, user }) => {
  const { showToast } = useToast();
  const storageKey = 'download-manager-tasks:' + user?.id;
  const [exportTasks, setExportTasks] = useState(() => {
    try {
      const items = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return items.filter(remote);
    } catch {
      return [];
    }
  });
  const started = useRef(new Set());
  const fetched = useRef(new Set());

  useEffect(() => {
    localStorage.removeItem('download-manager-tasks');
    if (user) localStorage.setItem(storageKey, JSON.stringify(exportTasks.filter(remote)));
  }, [storageKey, exportTasks, user]);

  useEffect(() => {
    if (!user?.is_superuser && user?.role !== 'TECHNICAL') return;
    api.get('balance/active-tasks/').then(({ data }) => {
      setExportTasks(prev => [...prev, ...data.filter(row => !prev.some(t => t.id === row.task_id))
        .map(row => ({
          ...row, id: row.task_id, type: 'global_' + row.type,
          name: getReportDisplayName('global_' + row.type), downloaded: !row.is_owner,
        }))]);
    }).catch(() => showToast('بازیابی گزارش‌ها انجام نشد.', 'error'));
  }, [user]);

  const updateTask = (id, data) => {
    setExportTasks(prev => prev.map(t => {
      if (t.id !== id || !active(t)) return t;
      if (data.status === 'PENDING' && t.status === 'PROCESSING') return t;
      return { ...t, ...data };
    }));
  };

  const downloadFile = async task => {
    try {
      const { data } = await api.get('balance/export-status/' + task.id + '/file/', { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'balance-' + task.id + (task.type === 'global_pdf' ? '.pdf' : '.xlsx');
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      showToast('دریافت فایل انجام نشد. دوباره تلاش کنید.', 'error');
    }
  };

  useEffect(() => {
    for (const task of exportTasks) {
      if (!remote(task) || task.status !== 'SUCCESS' || task.downloaded || fetched.current.has(task.id)) continue;
      fetched.current.add(task.id);
      setExportTasks(prev => prev.map(t => t.id === task.id ? { ...t, downloaded: true } : t));
      downloadFile(task);
    }
  }, [exportTasks]);

  // Queue scheduler logic
  useEffect(() => {
    const queuedTasks = exportTasks.filter(t => t.status === 'QUEUED');
    const runningTasks = exportTasks.filter(t => t.status === 'PENDING' || t.status === 'PROCESSING');
    
    if (runningTasks.length === 0 && queuedTasks.length > 0) {
      const nextTask = queuedTasks[0];
      if (started.current.has(nextTask.id)) return;
      started.current.add(nextTask.id);
      startQueuedTask(nextTask);
    }
  }, [exportTasks]);

  const startQueuedTask = async (task) => {
    // Mark as PENDING locally first
    setExportTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: 'PENDING' } : t));
    
    try {
      let endpoint = '';
      const params = new URLSearchParams();
      
      if (task.options) {
        Object.entries(task.options).forEach(([k, v]) => {
          if (v !== null && v !== undefined && v !== '') {
            params.append(k, v);
          }
        });
      }

      if (task.type === 'global_excel') {
        endpoint = 'balance/download-global/';
      } else if (task.type === 'global_pdf') {
        endpoint = 'balance/download-global-pdf/';
      } else if (task.type === 'balance_excel') {
        endpoint = 'balance/download/';
      } else if (task.type === 'balance_pdf') {
        endpoint = 'balance/download-pdf/';
      } else if (task.type === 'warehouse_excel') {
        endpoint = 'balance/download-warehouse/';
      } else if (task.type === 'contractors_excel') {
        endpoint = 'balance/download-contractors/';
      } else if (task.type === 'approvals_excel') {
        endpoint = 'balance/download-approvals/';
      } else if (task.type === 'global_csv') {
        endpoint = 'balance/download-global-csv/';
      }

      const isAsync = task.type === 'global_excel' || task.type === 'global_pdf';

      if (isAsync) {
        const response = await api.post(`${endpoint}?${params.toString()}`);
        const data = response.data;
        
        setExportTasks(prev => prev.map(t => t.id === task.id ? {
          ...t,
          id: data.task_id,
          status: data.status,
          progress: data.progress || 0,
          eta: data.eta || 0
        } : t));
      } else {
        // For synchronous tasks, download as blob
        const response = await api.get(`${endpoint}?${params.toString()}`, { responseType: 'blob' });
        
        // Trigger browser download
        const url = window.URL.createObjectURL(new Blob([response.data]));
        const link = document.createElement('a');
        link.href = url;
        
        let filename = 'report';
        if (task.type === 'balance_excel') filename = 'balance_report.xlsx';
        else if (task.type === 'balance_pdf') filename = 'balance_report.pdf';
        else if (task.type === 'warehouse_excel') filename = 'warehouse_inventory.xlsx';
        else if (task.type === 'contractors_excel') filename = 'contractors_list.xlsx';
        else if (task.type === 'approvals_excel') filename = 'approvals_list.xlsx';
        else if (task.type === 'global_csv') filename = 'global_material_balance.csv';
        
        link.setAttribute('download', filename);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);

        showToast(`${task.name} با موفقیت دانلود شد.`, 'success');

        setExportTasks(prev => prev.map(t => t.id === task.id ? {
          ...t,
          status: 'SUCCESS',
          progress: 100,
          downloaded: true
        } : t));
      }
    } catch (err) {
      console.error('Error starting queued task', err);
      setExportTasks(prev => prev.map(t => t.id === task.id ? {
        ...t,
        status: 'FAILURE',
        error_message: err.response?.data?.detail || 'خطا در شروع دانلود'
      } : t));
    }
  };

  const getReportDisplayName = (type, options) => {
    if (type === 'global_excel') return 'گزارش موازنه کل (اکسل)';
    if (type === 'global_pdf') return 'گزارش موازنه کل (PDF)';
    if (type === 'warehouse_excel') return 'خروجی اکسل موجودی انبار';
    if (type === 'contractors_excel') return 'خروجی اکسل لیست پیمانکاران';
    if (type === 'approvals_excel') return 'خروجی اکسل لیست تاییدیه‌ها';
    if (type === 'global_csv') return 'خروجی CSV موازنه کل';
    if (type === 'balance_excel') return 'گزارش موازنه (اکسل)';
    if (type === 'balance_pdf') return 'گزارش موازنه (PDF)';
    return 'گزارش خروجی';
  };

  const triggerExport = (type, options = {}, customName = null) => {
    const newTask = {
      id: 'local_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
      status: 'QUEUED',
      type: type,
      progress: 0,
      eta: 0,
      name: customName || getReportDisplayName(type, options),
      options: options,
      created_at: new Date().toISOString()
    };
    setExportTasks(prev => [newTask, ...prev]);
  };

  const handleResumeTask = task => {
    triggerExport(task.type, {}, task.name);
    handleClearCompletedTask(task.id);
  };

  const handleCancelTask = async task => {
    try {
      if (remote(task)) {
        const { data } = await api.post('balance/export-status/' + task.id + '/cancel/');
        if (data.status !== 'CANCELLED') {
          showToast('وضعیت گزارش تغییر کرده است.', 'info');
          return;
        }
      }
      setExportTasks(prev => prev.map(t => t.id === task.id
        ? { ...t, status: 'CANCELLED', progress: 0, eta: 0 } : t));
    } catch {
      showToast('لغو گزارش انجام نشد.', 'error');
    }
  };

  const handleClearCompletedTask = (taskId) => {
    setExportTasks(prev => prev.filter(t => t.id !== taskId));
  };

  const activeCount = exportTasks.filter(t => t.status === 'PENDING' || t.status === 'PROCESSING').length;

  return (
    <DownloadContext.Provider value={{
      exportTasks,
      triggerExport,
      downloadFile,
      handleResumeTask,
      handleCancelTask,
      handleClearCompletedTask,
      activeCount
    }}>
      {exportTasks.filter(task => remote(task) && active(task)).map(task =>
        <TaskMonitor key={task.id} id={task.id} onUpdate={updateTask} />)}
      {children}
    </DownloadContext.Provider>
  );
};

export const useDownloadManager = () => {
  const context = useContext(DownloadContext);
  if (!context) throw new Error("useDownloadManager must be used within DownloadProvider");
  return context;
};
