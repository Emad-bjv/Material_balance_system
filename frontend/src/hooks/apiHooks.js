import { useQuery, useMutation, useQueryClient, QueryClient } from '@tanstack/react-query';
import api from '../services/api';

// Create central QueryClient instance
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes fresh cache
      gcTime: 1000 * 60 * 30,    // 30 minutes garbage collection
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

// ─── QUERY HOOKS ─────────────────────────────────────────────────────────────

// Dashboard Overview Data
export const useDashboardData = () => {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const res = await api.get('dashboard/');
      return res.data;
    },
  });
};

// Contractors List
export const useContractors = (page = 1, search = '') => {
  return useQuery({
    queryKey: ['contractors', page, search],
    queryFn: async () => {
      const res = await api.get(`contractors/?page=${page}&search=${encodeURIComponent(search)}`);
      return res.data;
    },
  });
};

// Materials List
export const useMaterials = (page = 1) => {
  return useQuery({
    queryKey: ['materials', page],
    queryFn: async () => {
      const res = await api.get(`materials/${page ? `?page=${page}` : ''}`);
      return res.data;
    },
  });
};

// Work Categories
export const useCategories = (page = 1) => {
  return useQuery({
    queryKey: ['categories', page],
    queryFn: async () => {
      const res = await api.get(`categories/${page ? `?page=${page}` : ''}`);
      return res.data;
    },
  });
};

// Inbound Material Summary (for InboundModal)
export const useInboundSummary = (search = '', page = 1, enabled = true) => {
  return useQuery({
    queryKey: ['inboundSummary', search, page],
    queryFn: async () => {
      const res = await api.get('balance/inbound-summary/', {
        params: { search, page }
      });
      return res.data;
    },
    enabled: Boolean(enabled),
  });
};

// Inbound Details per group
export const useInboundDetails = (name, unit) => {
  return useQuery({
    queryKey: ['inboundDetails', name, unit],
    queryFn: async () => {
      const res = await api.get('balance/inbound-details/', {
        params: { name, unit }
      });
      return res.data.results || res.data;
    },
    enabled: Boolean(name && unit),
  });
};

// Outbound Summary (for OutboundModal)
export const useOutboundSummary = (enabled = true) => {
  return useQuery({
    queryKey: ['outboundSummary'],
    queryFn: async () => {
      const res = await api.get('balance/contractor-outbound/');
      return res.data;
    },
    enabled: Boolean(enabled),
  });
};

// Technical Office Approvals Summary (for ApprovalsModal)
export const useApprovalsSummary = (enabled = true) => {
  return useQuery({
    queryKey: ['approvalsSummary'],
    queryFn: async () => {
      const res = await api.get('balance/contractor-approvals/');
      return res.data;
    },
    enabled: Boolean(enabled),
  });
};

// Warehouse Inventory
export const useWarehouseInventory = () => {
  return useQuery({
    queryKey: ['warehouseInventory'],
    queryFn: async () => {
      const res = await api.get('balance/inventory/');
      const items = Array.isArray(res.data) ? res.data : (res.data.results || []);
      return items.sort((a, b) => (b.current_stock || 0) - (a.current_stock || 0));
    },
  });
};

// Global Balance Rows
export const useGlobalRows = (params, signal) => {
  return useQuery({
    queryKey: ['globalRows', params],
    queryFn: async () => {
      const res = await api.get('balance/global-rows/', { params, signal });
      return res.data;
    },
  });
};

// Dashboard Charts
export const useDashboardCharts = (period = 'month') => {
  return useQuery({
    queryKey: ['dashboardCharts', period],
    queryFn: async () => {
      const res = await api.get('dashboard/charts/', { params: { period } });
      return res.data;
    },
  });
};

// Technical Office Approvals List
export const useApprovalsList = (page = 1) => {
  return useQuery({
    queryKey: ['approvalsList', page],
    queryFn: async () => {
      const res = await api.get('approvals/', { params: { page } });
      return res.data;
    },
  });
};

// Notifications
export const useNotifications = () => {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await api.get('notifications/');
      return res.data;
    },
    refetchInterval: 30000, // Poll every 30 seconds
  });
};

// ─── MUTATION HOOKS (WITH AUTOMATIC QUERY INVALIDATION) ──────────────────────

// Create Contractor
export const useCreateContractor = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (contractorData) => {
      const res = await api.post('contractors/', contractorData);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contractors'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};

// Delete Contractor
export const useDeleteContractor = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      await api.delete(`contractors/${id}/`);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contractors'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};

// Create Work Category
export const useCreateCategory = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (categoryData) => {
      const res = await api.post('categories/', categoryData);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categories'] });
    },
  });
};

// Create Material Item
export const useCreateMaterial = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (materialData) => {
      const res = await api.post('materials/', materialData);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['materials'] });
      qc.invalidateQueries({ queryKey: ['warehouseInventory'] });
    },
  });
};

// Create Warehouse Transaction
export const useCreateTransaction = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (transactionData) => {
      const res = await api.post('transactions/', transactionData);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouseInventory'] });
      qc.invalidateQueries({ queryKey: ['globalRows'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['inboundSummary'] });
      qc.invalidateQueries({ queryKey: ['outboundSummary'] });
    },
  });
};

// Create Technical Approval
export const useCreateApproval = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (approvalData) => {
      const res = await api.post('approvals/', approvalData);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['approvals'] });
      qc.invalidateQueries({ queryKey: ['approvalsSummary'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};
