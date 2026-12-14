// src/services/purchaseService.ts
// Achats fournisseurs : liste, détail, création (API : /api/v1/purchases).
import api from '@/api/client';

// ---------------------------------------------------------------------------
// Types (alignés sur app/api/v1/endpoints/purchases.py)
// ---------------------------------------------------------------------------

export type PurchaseStatus = 'draft' | 'ordered' | 'received' | 'partial' | 'completed' | 'cancelled';
export type PurchasePaymentStatus = 'pending' | 'partial' | 'paid';

export interface PurchaseItem {
  id: string;
  product_id: string;
  product_code: string;
  product_name: string;
  quantity_ordered: number;
  quantity_received: number;
  quantity_pending: number;
  unit_price: number;
  discount_percent: number;
  tax_percent: number;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total: number;
  batch_number?: string | null;
  expiry_date?: string | null;
  status: string;
}

export interface Purchase {
  id: string;
  tenant_id: string;
  pharmacy_id: string;
  /** Branche où l'achat a été enregistré (null = achat historique non rattaché). */
  branch_id?: string | null;
  reference: string;
  supplier_id?: string | null;
  supplier_name: string;
  supplier_invoice?: string | null;
  purchase_date: string;
  delivery_date?: string | null;
  payment_due_date?: string | null;
  status: PurchaseStatus;
  payment_method?: string | null;
  payment_status: PurchasePaymentStatus;
  subtotal: number;
  discount_amount: number;
  shipping_cost: number;
  tax_amount: number;
  total_amount: number;
  amount_paid: number;
  amount_due: number;
  is_credit_purchase: boolean;
  notes?: string | null;
  delivery_notes?: string | null;
  created_by: string;
  created_at?: string | null;
  items: PurchaseItem[];
}

export interface PurchaseItemInput {
  product_id: string;
  product_name?: string;
  product_code?: string;
  quantity: number;
  unit_price: number;
  discount_percent?: number;
  tax_percent?: number;
  batch_number?: string;
  expiry_date?: string; // YYYY-MM-DD
}

export interface PurchaseCreateInput {
  reference?: string;
  supplier_id?: string;
  supplier_name?: string;
  supplier_invoice?: string;
  purchase_date?: string; // YYYY-MM-DD
  delivery_date?: string;
  payment_due_date?: string;
  status: PurchaseStatus;
  payment_method?: string;
  shipping_cost?: number;
  amount_paid?: number;
  is_credit_purchase?: boolean;
  update_stock?: boolean;
  notes?: string;
  delivery_notes?: string;
  items: PurchaseItemInput[];
}

export interface PurchaseReceiveLineInput {
  item_id: string;
  quantity_received: number;
  batch_number?: string;
  expiry_date?: string; // YYYY-MM-DD
}

export interface PurchaseReceiveInput {
  /** Omis : tout le reliquat est reçu. */
  items?: PurchaseReceiveLineInput[];
  delivery_date?: string;
  delivery_notes?: string;
  update_purchase_price?: boolean;
}

export interface PurchaseListParams {
  skip?: number;
  limit?: number;
  supplier_id?: string;
  status?: PurchaseStatus;
  payment_status?: PurchasePaymentStatus;
  is_credit_purchase?: boolean;
}

/** Fournisseur (GET /costs/suppliers) – seuls les champs utiles aux achats. */
export interface PurchaseSupplier {
  id: string;
  name: string;
  company_name?: string | null;
  phone?: string | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Nettoie les paramètres (retire undefined / chaînes vides). */
const clean = <T extends object>(params?: T): Partial<T> | undefined => {
  if (!params) return undefined;
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  ) as Partial<T>;
};

/** Extrait un message lisible d'une erreur axios (champ `detail` FastAPI). */
export const getPurchaseErrorMessage = (error: unknown, fallback = 'Une erreur est survenue'): string => {
  const err = error as {
    response?: { status?: number; data?: { detail?: unknown } };
    message?: string;
  };
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    // Erreurs de validation pydantic : [{ loc, msg }, ...]
    return detail
      .map((d: { loc?: unknown[]; msg?: string }) =>
        [d.loc?.slice(1).join('.'), d.msg].filter(Boolean).join(' : '),
      )
      .join(' ; ');
  }
  if (err?.response?.status === 403) return "Vous n'avez pas l'autorisation de gérer les achats";
  return err?.message || fallback;
};

/** Référence d'achat générée côté client : rend la création idempotente (anti double-clic / retry). */
export const generatePurchaseReference = (date: Date = new Date()): string => {
  const ymd = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('');
  const rand = Math.random().toString(16).slice(2, 8).toUpperCase().padEnd(6, '0');
  return `ACH-${ymd}-${rand}`;
};

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

/**
 * Pharmacie + branche actives, envoyées explicitement : le serveur filtre les achats
 * (et contrôle les produits) sur la branche de l'en-tête X-Branch-ID.
 */
const scope = (pharmacyId?: string, branchId?: string) => {
  const headers: Record<string, string> = {};
  if (pharmacyId) headers['X-Pharmacy-ID'] = pharmacyId;
  if (branchId) headers['X-Branch-ID'] = branchId;
  return Object.keys(headers).length ? { headers } : {};
};

export const purchaseService = {
  async list(params?: PurchaseListParams, pharmacyId?: string, branchId?: string): Promise<Purchase[]> {
    const { data } = await api.get('/purchases/', { params: clean(params), ...scope(pharmacyId, branchId) });
    return Array.isArray(data) ? data : [];
  },

  async get(id: string, pharmacyId?: string, branchId?: string): Promise<Purchase> {
    const { data } = await api.get(`/purchases/${id}`, scope(pharmacyId, branchId));
    return data;
  },

  async create(payload: PurchaseCreateInput, pharmacyId?: string, branchId?: string): Promise<Purchase> {
    const { data } = await api.post('/purchases/', payload, scope(pharmacyId, branchId));
    return data;
  },

  /** Réceptionne un approvisionnement : le serveur incrémente le stock et trace le mouvement. */
  async receive(id: string, payload: PurchaseReceiveInput = {}, pharmacyId?: string, branchId?: string): Promise<Purchase> {
    const { data } = await api.post(`/purchases/${id}/receive`, payload, scope(pharmacyId, branchId));
    return data;
  },

  /** Annule une commande non encore livrée (sans effet sur le stock). */
  async cancel(id: string, pharmacyId?: string, branchId?: string): Promise<Purchase> {
    const { data } = await api.post(`/purchases/${id}/cancel`, undefined, scope(pharmacyId, branchId));
    return data;
  },

  /** Transforme un achat en achat à crédit (crée la dette fournisseur). Requiert un supplier_id. */
  async createSupplierCredit(purchaseId: string): Promise<void> {
    await api.post(`/supplier-credit/purchase-credit/${purchaseId}`);
  },

  async listSuppliers(): Promise<PurchaseSupplier[]> {
    const { data } = await api.get('/costs/suppliers', { params: { limit: 1000 } });
    return Array.isArray(data) ? data : [];
  },
};

export default purchaseService;
