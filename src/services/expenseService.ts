// src/services/expenseService.ts
// Dépenses — API /api/v1/expenses (app/api/v1/endpoints/expenses.py).
import api from '@/api/client';

export const EXPENSE_TYPES: { value: string; label: string }[] = [
  { value: 'salaire', label: 'Salaires' },
  { value: 'loyer', label: 'Loyer' },
  { value: 'electricite', label: 'Électricité' },
  { value: 'eau', label: 'Eau' },
  { value: 'internet', label: 'Internet' },
  { value: 'telephone', label: 'Téléphone' },
  { value: 'fournitures', label: 'Fournitures' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'transport', label: 'Transport' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'logiciel', label: 'Logiciel' },
  { value: 'assurance', label: 'Assurance' },
  { value: 'frais_bancaires', label: 'Frais bancaires' },
  { value: 'impots', label: 'Impôts et taxes' },
  { value: 'diverse', label: 'Divers' },
];

export const PAYMENT_METHODS: { value: string; label: string }[] = [
  { value: 'cash', label: 'Espèces' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'virement', label: 'Virement' },
  { value: 'cheque', label: 'Chèque' },
  { value: 'carte', label: 'Carte' },
];

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface Expense {
  id: string;
  branch_id: string | null;
  user_id: string | null;
  expense_date: string;
  expense_type: string;
  amount: number;
  currency: string | null;
  tax_amount: number;
  total_amount: number;
  supplier: string | null;
  payee: string | null;
  payment_method: string | null;
  payment_reference: string | null;
  description: string | null;
  notes: string | null;
  invoice_number: string | null;
  approval_status: ApprovalStatus;
  rejection_reason: string | null;
  branch_name: string | null;
  user_name: string | null;
  created_at: string;
}

export interface ExpensePayload {
  branch_id?: string | null;
  expense_date: string;
  expense_type: string;
  amount: number;
  tax_amount?: number;
  currency?: string;
  supplier?: string;
  payee?: string;
  payment_method?: string;
  payment_reference?: string;
  description?: string;
  notes?: string;
  invoice_number?: string;
}

export interface ExpenseListFilters {
  branch_id?: string;
  expense_type?: string;
  approval_status?: string;
  start_date?: string;
  end_date?: string;
  search?: string;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const normalize = (e: any): Expense => ({
  ...e,
  amount: num(e.amount),
  tax_amount: num(e.tax_amount),
  total_amount: e.total_amount != null ? num(e.total_amount) : num(e.amount) + num(e.tax_amount),
});

export function extractErrorMessage(err: any, fallback = 'Une erreur est survenue'): string {
  const d = err?.response?.data?.detail ?? err?.response?.data?.message;
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) {
    return d
      .map((x) => `${(x.loc || []).slice(1).join('.') || 'champ'} : ${x.msg}`)
      .join(' ; ');
  }
  return err?.message || fallback;
}

const clean = <T extends Record<string, any>>(o: T): T => {
  const r: any = {};
  Object.entries(o).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') r[k] = v;
  });
  return r;
};

export const expenseService = {
  /** Charge toutes les dépenses correspondant aux filtres (pages de 100). */
  async listAll(filters: ExpenseListFilters = {}): Promise<Expense[]> {
    const out: Expense[] = [];
    for (let page = 1; page <= 20; page++) {
      const { data } = await api.get('/expenses/', {
        params: clean({ ...filters, page, per_page: 100, sort_by: 'expense_date', sort_desc: true }),
      });
      const items = (data?.items || []).map(normalize);
      out.push(...items);
      if (page >= (data?.total_pages || 1)) break;
    }
    return out;
  },

  async create(payload: ExpensePayload): Promise<Expense> {
    const { data } = await api.post('/expenses/', clean(payload));
    return normalize(data);
  },

  async update(id: string, payload: Partial<ExpensePayload>): Promise<Expense> {
    const { data } = await api.put(`/expenses/${id}`, clean(payload));
    return normalize(data);
  },

  async remove(id: string): Promise<void> {
    await api.delete(`/expenses/${id}`);
  },

  async approve(id: string, approved: boolean, rejection_reason?: string): Promise<Expense> {
    const { data } = await api.post(`/expenses/${id}/approve`, { approved, rejection_reason });
    return normalize(data);
  },
};
