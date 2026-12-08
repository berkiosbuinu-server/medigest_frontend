import api from '@/api/client';

export interface Supplier {
  id: string;
  name: string;
  company_name?: string | null;
  type_supplier?: string | null;
  contact_person?: string | null;
  phone?: string | null;
  phone_secondary?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
  website?: string | null;
  tax_id?: string | null;
  rccm?: string | null;
  id_nat?: string | null;
  bank_name?: string | null;
  bank_account?: string | null;
  bank_swift?: string | null;
  payment_terms?: string | null;
  notes?: string | null;
  categories?: string[];
  rating?: number;
  is_active?: boolean;
  created_at?: string;
}

export type SupplierPayload = Omit<Supplier, 'id' | 'rating' | 'is_active' | 'created_at'>;

export interface SupplierBalance {
  supplier_id: string;
  supplier_name?: string;
  total_credit: number;
  total_repaid: number;
  current_debt: number;
  status?: string;
}

export const getSuppliers = async (search?: string): Promise<Supplier[]> => {
  const { data } = await api.get('/costs/suppliers', { params: { limit: 1000, ...(search ? { search } : {}) } });
  return data;
};

export const createSupplier = async (payload: Partial<SupplierPayload>): Promise<Supplier> =>
  (await api.post('/costs/suppliers', payload)).data;

export const updateSupplier = async (id: string, payload: Partial<SupplierPayload>): Promise<Supplier> =>
  (await api.put(`/costs/suppliers/${id}`, payload)).data;

// Dettes envers les fournisseurs (peut échouer sans bloquer la page)
export const getSupplierBalances = async (): Promise<{ total_debt: number; suppliers: SupplierBalance[] }> => {
  const { data } = await api.get('/supplier-credit/all-supplier-balances');
  return { total_debt: Number(data?.total_debt || 0), suppliers: data?.suppliers || [] };
};

export interface SupplierTransaction {
  id: string;
  type: string;
  amount: number;
  balance_before: number;
  balance_after: number;
  description?: string | null;
  reference?: string | null;
  created_at?: string | null;
  created_by_name?: string | null;
}

export interface SupplierPaymentPayload {
  supplier_id: string;
  amount: number;
  payment_method: string;
  payment_reference?: string;
  notes?: string;
}

// Payer (rembourser) un fournisseur
export const paySupplier = async (payload: SupplierPaymentPayload) =>
  (await api.post('/supplier-credit/manual-repayment', payload)).data as {
    success: boolean; message: string; current_debt: number; status?: string;
  };

export const getSupplierTransactions = async (supplierId: string): Promise<SupplierTransaction[]> =>
  (await api.get(`/supplier-credit/transactions/${supplierId}`)).data;
