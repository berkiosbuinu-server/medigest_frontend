// src/services/cashRegisterService.ts
/**
 * Client API du mode « caisse » (par branche).
 * Miroir de app/api/v1/endpoints/cash_register.py  →  préfixe /cash-register
 *
 * La branche est transmise automatiquement par l'en-tête X-Branch-ID
 * (intercepteur de src/api/client.ts). On peut la forcer avec `branchId`.
 *
 * Les montants (Decimal côté serveur) peuvent arriver sous forme de chaîne :
 * on les normalise avec `toNumber`.
 */
import api from '@/api/client';

// ============================================================================
// TYPES
// ============================================================================

export type CashOrderStatus = 'waiting' | 'paid' | 'cancelled';
export type CashPaymentMethod = 'cash' | 'mobile_money' | 'card' | 'check' | 'bank_transfer';

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Espèces',
  mobile_money: 'Mobile Money',
  card: 'Carte bancaire',
  check: 'Chèque',
  bank_transfer: 'Virement',
};

export interface Cashier {
  id: string;
  user_id: string;
  branch_id: string;
  user_name?: string | null;
  user_email?: string | null;
  user_role?: string | null;
  is_active: boolean;
  created_at?: string | null;
}

export interface CashSettings {
  branch_id: string;
  branch_name?: string | null;
  is_enabled: boolean;
  direct_sale_enabled: boolean;
  enabled_at?: string | null;
  cashiers: Cashier[];
  waiting_orders: number;
  current_user_is_cashier: boolean;
}

export interface CashOrderItem {
  product_id: string;
  product_code?: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  tva_amount: number;
  total: number;
}

export interface CashOrder {
  id: string;
  sale_id: string;
  branch_id: string;
  queue_date: string;
  queue_number: number;
  status: CashOrderStatus;
  seller_id: string;
  seller_name: string;
  invoice_number?: string | null;
  sale_reference?: string | null;
  customer_name?: string | null;
  items_count: number;
  total_amount: number;
  is_credit: boolean;
  payment_method?: string | null;
  payment_reference?: string | null;
  amount_received?: number | null;
  change_amount?: number | null;
  cashier_id?: string | null;
  cashier_name?: string | null;
  validated_at?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  created_at?: string | null;
  items?: CashOrderItem[] | null;
}

export interface CashOrderList {
  items: CashOrder[];
  total: number;
  waiting_count: number;
  waiting_amount: number;
}

export interface CashOrderFilters {
  status?: CashOrderStatus;
  seller_id?: string;
  start_date?: string;
  end_date?: string;
  search?: string;
  skip?: number;
  limit?: number;
}

export interface ValidatePayload {
  payment_method?: CashPaymentMethod;
  amount_received?: number;
  payment_reference?: string;
  notes?: string;
}

export interface CashReportSale {
  sale_id: string;
  cash_order_id: string;
  queue_number: number;
  invoice_number?: string | null;
  reference?: string | null;
  customer_name?: string | null;
  items_count: number;
  amount: number;
  payment_method?: string | null;
  payment_reference?: string | null;
  amount_received?: number | null;
  change_amount?: number | null;
  is_credit: boolean;
  sale_status?: string | null;
  created_at?: string | null;
  validated_at?: string | null;
  cashier_id?: string | null;
  cashier_name?: string | null;
}

export interface CashReportUser {
  seller_id: string;
  seller_name: string;
  sales_count: number;
  total_amount: number;
  sales: CashReportSale[];
}

export interface CashReportByMethod {
  payment_method: string;
  sales_count: number;
  total_amount: number;
}

export interface CashReport {
  branch_id: string;
  branch_name?: string | null;
  cashier_id?: string | null;
  cashier_name?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  sales_count: number;
  total_amount: number;
  cancelled_count: number;
  by_payment_method: CashReportByMethod[];
  users: CashReportUser[];
}

export interface CashReportFilters {
  cashier_id?: string;
  start_date?: string;
  end_date?: string;
}

// ============================================================================
// HELPERS
// ============================================================================

export const toNumber = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? 0));
  return Number.isFinite(n) ? n : 0;
};

const normalizeItem = (i: any): CashOrderItem => ({
  ...i,
  quantity: toNumber(i.quantity),
  unit_price: toNumber(i.unit_price),
  discount_percent: toNumber(i.discount_percent),
  tva_amount: toNumber(i.tva_amount),
  total: toNumber(i.total),
});

const normalizeOrder = (o: any): CashOrder => ({
  ...o,
  total_amount: toNumber(o.total_amount),
  amount_received: o.amount_received == null ? null : toNumber(o.amount_received),
  change_amount: o.change_amount == null ? null : toNumber(o.change_amount),
  items: Array.isArray(o.items) ? o.items.map(normalizeItem) : o.items ?? null,
});

const normalizeReportSale = (s: any): CashReportSale => ({
  ...s,
  amount: toNumber(s.amount),
  amount_received: s.amount_received == null ? null : toNumber(s.amount_received),
  change_amount: s.change_amount == null ? null : toNumber(s.change_amount),
});

const clean = <T extends Record<string, any>>(obj: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== '')
  ) as Partial<T>;

/** Extrait un message lisible d'une erreur FastAPI (detail str | {message} | liste 422). */
export const getCashErrorMessage = (error: any, fallback = 'Une erreur est survenue.'): string => {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (detail?.message) return detail.message;
  if (Array.isArray(detail) && detail[0]?.msg) return detail.map((d: any) => d.msg).join(' · ');
  return error?.message || fallback;
};

export const getCashErrorCode = (error: any): string | undefined =>
  error?.response?.data?.detail?.error;

// ============================================================================
// SERVICE
// ============================================================================

const withBranch = (branchId?: string) => (branchId ? { branch_id: branchId } : {});

export const cashRegisterService = {
  // ----- Réglages & caissiers ------------------------------------------------
  async getSettings(branchId?: string): Promise<CashSettings> {
    const { data } = await api.get('/cash-register/settings', { params: withBranch(branchId) });
    return data;
  },

  async updateSettings(
    payload: { is_enabled: boolean; direct_sale_enabled?: boolean },
    branchId?: string
  ): Promise<CashSettings> {
    const { data } = await api.put('/cash-register/settings', payload, {
      params: withBranch(branchId),
    });
    return data;
  },

  async listCashiers(includeInactive = false, branchId?: string): Promise<Cashier[]> {
    const { data } = await api.get('/cash-register/cashiers', {
      params: { include_inactive: includeInactive, ...withBranch(branchId) },
    });
    return data;
  },

  async assignCashier(userId: string, branchId?: string): Promise<Cashier> {
    const { data } = await api.post(
      '/cash-register/cashiers',
      { user_id: userId },
      { params: withBranch(branchId) }
    );
    return data;
  },

  async removeCashier(userId: string, branchId?: string): Promise<void> {
    await api.delete(`/cash-register/cashiers/${userId}`, { params: withBranch(branchId) });
  },

  // ----- File d'attente ------------------------------------------------------
  async listOrders(filters: CashOrderFilters = {}, branchId?: string): Promise<CashOrderList> {
    const { data } = await api.get('/cash-register/orders', {
      params: { ...clean(filters), ...withBranch(branchId) },
    });
    return {
      items: (data.items ?? []).map(normalizeOrder),
      total: data.total ?? 0,
      waiting_count: data.waiting_count ?? 0,
      waiting_amount: toNumber(data.waiting_amount),
    };
  },

  async getOrder(orderId: string, branchId?: string): Promise<CashOrder> {
    const { data } = await api.get(`/cash-register/orders/${orderId}`, {
      params: withBranch(branchId),
    });
    return normalizeOrder(data);
  },

  async validateOrder(
    orderId: string,
    payload: ValidatePayload,
    branchId?: string
  ): Promise<CashOrder> {
    const { data } = await api.post(
      `/cash-register/orders/${orderId}/validate`,
      clean(payload),
      { params: withBranch(branchId) }
    );
    return normalizeOrder(data);
  },

  async cancelOrder(orderId: string, reason?: string, branchId?: string): Promise<CashOrder> {
    const { data } = await api.post(
      `/cash-register/orders/${orderId}/cancel`,
      reason ? { reason } : {},
      { params: withBranch(branchId) }
    );
    return normalizeOrder(data);
  },

  // ----- Rapport -------------------------------------------------------------
  async getReport(filters: CashReportFilters = {}, branchId?: string): Promise<CashReport> {
    const { data } = await api.get('/cash-register/report', {
      params: { ...clean(filters), ...withBranch(branchId) },
    });
    return {
      ...data,
      total_amount: toNumber(data.total_amount),
      by_payment_method: (data.by_payment_method ?? []).map((m: any) => ({
        ...m,
        total_amount: toNumber(m.total_amount),
      })),
      users: (data.users ?? []).map((u: any) => ({
        ...u,
        total_amount: toNumber(u.total_amount),
        sales: (u.sales ?? []).map(normalizeReportSale),
      })),
    };
  },
};

export default cashRegisterService;
