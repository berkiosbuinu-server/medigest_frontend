// src/services/debtService.ts
// Dettes clients : tout passe par le serveur (API /api/v1).
//
//  - Création d'une dette (avec ou sans acompte)  -> POST /sales/ avec `amount_paid`
//      Le serveur décrémente le stock, crée la dette (reste à payer) et enregistre
//      l'acompte comme premier paiement. `amount_paid` est facultatif : 0 = sans acompte.
//  - Liste / détail des dettes                    -> GET  /debts/ , GET /debts/{id}
//  - Paiement d'une dette                         -> POST /debts/{id}/payments
//  - Historique des paiements d'une dette         -> GET  /debts/{id}/payments
//  - Recherche produit (autocomplétion)           -> GET  /stock/?search=...
//  - Recherche client (autocomplétion)            -> GET  /customers/search?q=...
import api from '@/api/client';
import { inventoryService } from '@/services/inventoryService';
import { saleService, type SaleResponse } from '@/services/saleService';
import type { Product } from '@/types/inventory.types';

// ---------------------------------------------------------------------------
// Types (alignés sur app/api/v1/endpoints/debts.py : DebtOut)
// ---------------------------------------------------------------------------

export type DebtStatus =
  | 'pending'
  | 'partially_paid'
  | 'paid'
  | 'overdue'
  | 'defaulted'
  | 'cancelled';

export interface ApiDebt {
  id: string;
  tenant_id: string;
  customer_id: string;
  customer_name?: string | null;
  sale_id?: string | null;
  currency: string;
  initial_amount: number;
  paid_amount: number;
  remaining_amount: number;
  interest_rate: number;
  interest_amount: number;
  issue_date: string;
  due_date: string;
  last_payment_date?: string | null;
  status: DebtStatus | string;
  notes?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiDebtPayment {
  id: string;
  debt_id: string;
  amount: number;
  payment_method: string;
  reference?: string | null;
  notes?: string | null;
  status?: string;
  processed_by?: string | null;
  processed_by_name?: string | null;
  created_at: string;
}

export interface CustomerOption {
  id: string;
  full_name: string;
  telephone?: string | null;
  dette_actuelle?: number;
}

export interface CreateDebtInput {
  items: { product_id: string; quantity: number }[];
  customer_id?: string | null;
  customer_name: string;
  customer_phone?: string;
  due_date: string; // yyyy-MM-dd
  /** Acompte facultatif : 0 / undefined = aucune avance. */
  deposit?: number;
  payment_method?: string;
  notes?: string;
  pharmacy_id?: string;
  branch_id?: string;
}

export interface PayDebtInput {
  amount: number;
  payment_method: string;
  notes?: string;
}

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function extractErrorMessage(error: unknown, fallback = 'Une erreur est survenue'): string {
  const e = error as any;
  const detail = e?.response?.data?.detail ?? e?.response?.data?.message ?? e?.detail ?? e?.message;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((d: any) => d?.msg || d?.message || JSON.stringify(d)).join(' ; ');
  }
  return fallback;
}

const normalizeDebt = (d: any): ApiDebt => ({
  ...d,
  initial_amount: num(d.initial_amount),
  paid_amount: num(d.paid_amount),
  remaining_amount: num(d.remaining_amount),
  interest_rate: num(d.interest_rate),
  interest_amount: num(d.interest_amount),
  currency: d.currency || 'FC',
});

const normalizePayment = (p: any, debtId?: string): ApiDebtPayment => ({
  id: String(p.id),
  debt_id: String(p.debt_id ?? debtId ?? ''),
  amount: num(p.amount),
  payment_method: p.payment_method || 'cash',
  reference: p.reference ?? null,
  notes: p.notes ?? null,
  status: p.status,
  processed_by: p.processed_by ?? p.received_by ?? null,
  processed_by_name: p.processed_by_name ?? null,
  created_at: p.created_at ?? p.payment_date ?? new Date().toISOString(),
});

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

class DebtService {
  // ----- Produits / clients (autocomplétion) -------------------------------

  /** Recherche serveur de produits : dès 1 lettre (nom, code, ...). */
  async searchProducts(query: string, opts?: { signal?: AbortSignal; limit?: number }): Promise<Product[]> {
    const q = query.trim();
    if (!q) return [];
    const res = await inventoryService.getProducts({
      search: q,
      limit: opts?.limit ?? 20,
      skip: 0,
      sort_by: 'name',
      sort_order: 'asc',
    });
    return res.products ?? [];
  }

  async searchCustomers(query: string): Promise<CustomerOption[]> {
    const q = query.trim();
    if (!q) return [];
    const { data } = await api.get('/customers/search', { params: { q } });
    const rows: any[] = Array.isArray(data) ? data : data?.items ?? [];
    return rows.map((c) => ({
      id: String(c.id),
      full_name: c.full_name || [c.prenom, c.nom].filter(Boolean).join(' ') || c.nom,
      telephone: c.telephone ?? null,
      dette_actuelle: num(c.dette_actuelle),
    }));
  }

  // ----- Dettes -----------------------------------------------------------

  async listDebts(params?: { status?: string; customer_id?: string; overdue_only?: boolean }): Promise<ApiDebt[]> {
    const { data } = await api.get('/debts/', { params: { limit: 1000, ...params } });
    const rows: any[] = Array.isArray(data) ? data : data?.items ?? [];
    return rows.map(normalizeDebt);
  }

  async getDebt(id: string): Promise<ApiDebt> {
    const { data } = await api.get(`/debts/${id}`);
    return normalizeDebt(data);
  }

  /**
   * Enregistre une dette client. Le serveur crée la vente (stock décrémenté),
   * la dette et — si `deposit` > 0 — l'acompte. L'acompte est facultatif.
   */
  async createDebt(input: CreateDebtInput): Promise<SaleResponse> {
    const deposit = Math.max(0, num(input.deposit));
    const payload: Record<string, unknown> = {
      items: input.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
      payment_method: input.payment_method || 'cash',
      customer_name: input.customer_name.trim(),
      credit_due_date: input.due_date,
      // Toujours envoyé : 0 = aucun acompte (sinon le serveur considérerait la vente comme payée).
      amount_paid: deposit,
      notes: input.notes?.trim() || undefined,
    };
    if (input.customer_id) payload.customer_id = input.customer_id;
    if (input.customer_phone?.trim()) payload.customer_phone = input.customer_phone.trim();
    if (input.pharmacy_id) payload.pharmacy_id = input.pharmacy_id;
    if (input.branch_id) payload.branch_id = input.branch_id;

    const { data } = await api.post('/sales/', payload);
    return (data?.sale ?? data) as SaleResponse;
  }

  // ----- Paiements --------------------------------------------------------

  async payDebt(debtId: string, input: PayDebtInput): Promise<ApiDebtPayment | null> {
    const { data } = await api.post(`/debts/${debtId}/payments`, {
      amount: input.amount,
      payment_method: input.payment_method,
      notes: input.notes || undefined,
    });
    return data && data.id ? normalizePayment(data, debtId) : null;
  }

  async getDebtPayments(debtId: string): Promise<ApiDebtPayment[]> {
    const { data } = await api.get(`/debts/${debtId}/payments`);
    const rows: any[] = Array.isArray(data) ? data : data?.items ?? [];
    return rows.map((p) => normalizePayment(p, debtId));
  }

  /** Vente (avec articles) liée à une dette, pour imprimer la facture. */
  async getSale(saleId: string): Promise<SaleResponse> {
    return saleService.getSale(saleId);
  }
}

export const debtService = new DebtService();
export default debtService;
