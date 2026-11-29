import api from '@/api/client';

export interface Supplier {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
}

export const getSuppliers = async (): Promise<Supplier[]> => {
  const { data } = await api.get('/costs/suppliers', { params: { limit: 1000 } });
  return data;
};