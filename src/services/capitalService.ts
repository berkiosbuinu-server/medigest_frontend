// src/services/capitalService.ts
// Capital & chiffre d'affaires — API /api/v1/capital (app/api/v1/capital.py).
// Utilise le client axios du projet : URL du serveur, jeton d'authentification et
// en-têtes X-Pharmacy-ID / X-Branch-ID / X-Tenant-ID sont ajoutés automatiquement.
import api from '@/api/client';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CapitalCategory = 'cash' | 'stock' | 'equipment' | 'other';

export interface CapitalTransaction {
  id: string;
  capital_id: string;
  tenant_id: string;
  pharmacy_id: string;
  branch_id: string | null;
  transaction_type: string; // initial | increase | decrease | profit_added | loss_deducted
  transaction_category: string; // cash | stock | equipment | other | all | turnover | expense
  amount: number;
  previous_capital: number;
  new_capital: number;
  reference_id: string | null;
  reference_type: string | null;
  description: string | null;
  notes: string | null;
  transaction_date: string;
  created_at: string;
  created_by: string | null;
}

export interface CapitalData {
  id: string;
  tenant_id: string;
  pharmacy_id: string;
  branch_id: string | null;
  initial_capital: number;
  current_capital: number;
  cash_capital: number;
  stock_capital: number;
  equipment_capital: number;
  other_capital: number;
  start_date: string | null;
  last_update_date: string | null;
  notes: string | null;
  created_at: string | null;
  updated_at: string | null;
  stock_value_real: number;
  stock_variance: number;
  transactions?: CapitalTransaction[];
  transactions_count?: number;
}

export interface CapitalPerformance {
  current_capital: number;
  initial_capital: number;
  variation: number;
  growth_rate: number;
  stock_value: number;
  cash_value: number;
  equipment_value: number;
  other_value: number;
  total_sales: number;
  total_expenses: number;
  total_debts: number;
  net_profit: number;
  roi: number;
}

export interface CapitalEvolution {
  period: string;
  date: string | null;
  capital: number;
  transactions_count: number;
}

export interface TurnoverStats {
  total_turnover: number;
  net_turnover: number;
  tax_amount: number;
  discount_amount: number;
  sales_count: number;
  items_sold: number;
  period_type: string;
  period_start: string;
  period_end: string;
  daily_average: number;
  weekly_average: number;
  monthly_average: number;
  comparison?: {
    previous_total?: number;
    variation?: number;
    trend?: string;
  };
}

export interface TurnoverTrend {
  year: number;
  month: number;
  month_name: string;
  period: string;
  total_turnover: number;
  expenses: number;
  profit: number;
  sales_count: number;
  days_in_month: number;
  moving_average_3m: number;
}

export interface FinancialReport {
  pharmacy: { id: string; name: string; license_number: string };
  branch: { id: string | null; name: string | null };
  period: { start_date: string; end_date: string; days: number };
  balance_sheet: {
    assets: {
      stock_value: number;
      cash_capital: number;
      equipment_capital: number;
      other_assets: number;
      receivables: number;
      total_assets: number;
    };
    liabilities: { debts: number; total_liabilities: number };
    equity: {
      initial_capital: number;
      current_capital: number;
      retained_earnings: number;
      total_equity: number;
    };
  };
  income_statement: {
    revenue: { total_sales: number; total_revenue: number };
    expenses: { total_expenses: number; expenses_breakdown: Array<{ category: string; amount: number }> };
    profit: { gross_profit: number; net_profit: number; profit_margin: number };
  };
  cash_flow: { beginning_cash: number; cash_in: number; cash_out: number; ending_cash: number };
  key_metrics: {
    roe: number;
    profit_margin: number;
    stock_turnover: number;
    debt_to_equity: number;
    current_ratio: number;
  };
}

export interface CapitalMovementPayload {
  amount: number;
  category: CapitalCategory;
  description?: string;
  branch_id?: string | null;
}

export interface InitializeCapitalPayload {
  initial_capital: number;
  cash_capital: number;
  stock_capital: number;
  equipment_capital: number;
  other_capital: number;
  notes?: string;
  branch_id?: string | null;
}

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

export function extractErrorMessage(error: unknown, fallback = 'Une erreur est survenue'): string {
  const e = error as any;
  const detail = e?.response?.data?.detail ?? e?.response?.data?.message ?? e?.message;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((d: any) => d?.msg || d?.message || JSON.stringify(d)).join(' ; ');
  }
  return fallback;
}

const branchParams = (branchId?: string | null) =>
  branchId && branchId !== 'all' ? { branch_id: branchId } : {};

// ---------------------------------------------------------------------------
// Appels serveur
// ---------------------------------------------------------------------------

export const capitalService = {
  async getCapital(branchId?: string | null, limitTransactions = 200): Promise<CapitalData> {
    const { data } = await api.get('/capital/', {
      params: { include_transactions: true, limit_transactions: limitTransactions, ...branchParams(branchId) },
    });
    return data;
  },

  async getPerformance(branchId?: string | null): Promise<CapitalPerformance> {
    const { data } = await api.get('/capital/performance', { params: branchParams(branchId) });
    return data;
  },

  async getEvolution(months = 12, branchId?: string | null): Promise<CapitalEvolution[]> {
    const { data } = await api.get('/capital/evolution', { params: { months, ...branchParams(branchId) } });
    return data?.evolution ?? [];
  },

  async getTurnover(periodType: string, branchId?: string | null): Promise<TurnoverStats> {
    const { data } = await api.get('/capital/turnover', {
      params: { period_type: periodType, ...branchParams(branchId) },
    });
    return data;
  },

  async getTurnoverTrend(months = 12, branchId?: string | null): Promise<TurnoverTrend[]> {
    const { data } = await api.get('/capital/turnover/trend', { params: { months, ...branchParams(branchId) } });
    return data?.trend ?? [];
  },

  async getFinancialReport(branchId?: string | null): Promise<FinancialReport> {
    const { data } = await api.get('/capital/financial-report', { params: branchParams(branchId) });
    return data;
  },

  /** Export du rapport financier (csv ou excel) : renvoie le fichier. */
  async exportFinancialReport(format: 'csv' | 'excel', branchId?: string | null): Promise<Blob> {
    const { data } = await api.get('/capital/financial-report', {
      params: { format, ...branchParams(branchId) },
      responseType: 'blob',
    });
    return data as Blob;
  },

  async addCapital(payload: CapitalMovementPayload) {
    const body: Record<string, unknown> = {
      amount: payload.amount,
      category: payload.category,
      description: payload.description || undefined,
    };
    if (payload.branch_id && payload.branch_id !== 'all') body.branch_id = payload.branch_id;
    const { data } = await api.post('/capital/add', body);
    return data;
  },

  async withdrawCapital(payload: CapitalMovementPayload) {
    const body: Record<string, unknown> = {
      amount: payload.amount,
      category: payload.category,
      description: payload.description || undefined,
    };
    if (payload.branch_id && payload.branch_id !== 'all') body.branch_id = payload.branch_id;
    const { data } = await api.post('/capital/withdraw', body);
    return data;
  },

  async initializeCapital(payload: InitializeCapitalPayload) {
    const body: Record<string, unknown> = { ...payload };
    if (!payload.branch_id || payload.branch_id === 'all') delete body.branch_id;
    const { data } = await api.post('/capital/initialize', body);
    return data;
  },

  async syncTurnover(branchId?: string | null) {
    const { data } = await api.post('/capital/turnover/sync', null, {
      params: { force_update: true, ...branchParams(branchId) },
    });
    return data;
  },
};

export default capitalService;
