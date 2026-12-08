// Page /suppliers — Fournisseurs & grossistes (liste, recherche, création, modification, dettes)
import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Building2, Edit3, Loader2, Mail, MapPin, Phone, Plus, Search, Truck, Wallet, X } from 'lucide-react';
import {
  createSupplier, getSupplierBalances, getSuppliers, updateSupplier, type Supplier, type SupplierPayload,
} from '@/services/supplierService';

const EMPTY: Partial<SupplierPayload> = {
  name: '', company_name: '', contact_person: '', phone: '', phone_secondary: '', email: '', address: '',
  city: '', province: '', country: 'RDC', website: '', tax_id: '', rccm: '', id_nat: '', bank_name: '',
  bank_account: '', bank_swift: '', payment_terms: '', notes: '', type_supplier: '',
};

const errMsg = (e: any, fallback: string) => {
  const status = e?.response?.status;
  if (status === 403) return "Vous n'avez pas la permission de gérer les fournisseurs.";
  const d = e?.response?.data?.detail;
  return typeof d === 'string' ? d : fallback;
};

const Field: React.FC<{ label: string; value?: string | null; onChange: (v: string) => void; type?: string; required?: boolean; span2?: boolean }> =
  ({ label, value, onChange, type = 'text', required, span2 }) => (
    <label className={`block ${span2 ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1 block text-xs font-bold text-slate-500">{label}{required && ' *'}</span>
      <input type={type} value={value ?? ''} onChange={(e) => onChange(e.target.value)}
             className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500" />
    </label>
  );

export default function Suppliers() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState<Partial<SupplierPayload> | null>(null);

  const { data: suppliers = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['suppliers', search],
    queryFn: () => getSuppliers(search.trim() || undefined),
  });

  // Dettes : chargées à part, une erreur n'empêche pas d'afficher la liste
  const { data: balances } = useQuery({ queryKey: ['supplier-balances'], queryFn: getSupplierBalances, retry: false });
  const debtOf = useMemo(() => {
    const m = new Map<string, number>();
    balances?.suppliers.forEach((b) => m.set(b.supplier_id, Number(b.current_debt || 0)));
    return m;
  }, [balances]);

  const save = useMutation({
    mutationFn: async () => {
      if (!form?.name?.trim()) throw new Error('Le nom du fournisseur est obligatoire.');
      // champs vides -> null (évite d'enregistrer des chaînes vides)
      const payload: any = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === 'string' && v.trim() === '' ? null : v]));
      payload.name = form.name.trim();
      return editing ? updateSupplier(editing.id, payload) : createSupplier(payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'Fournisseur mis à jour avec succès' : 'Fournisseur créé avec succès');
      setForm(null);
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      qc.invalidateQueries({ queryKey: ['supplier-balances'] });
    },
    onError: (e: any) => toast.error(e?.message && !e?.response ? e.message : errMsg(e, "Impossible d'enregistrer le fournisseur")),
  });

  const openCreate = () => { setEditing(null); setForm({ ...EMPTY }); };
  const openEdit = (s: Supplier) => { setEditing(s); setForm({ ...EMPTY, ...s }); };
  const set = (k: keyof SupplierPayload) => (v: string) => setForm((f) => ({ ...(f || {}), [k]: v }));

  const totalDebt = balances?.total_debt ?? 0;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Fournisseurs & Grossistes</h1>
          <p className="text-sm text-slate-500">{suppliers.length} fournisseur(s)</p>
        </div>
        <button onClick={openCreate} className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700">
          <Plus size={16} /> Nouveau fournisseur
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Fournisseurs</p>
          <p className="mt-2 text-2xl font-black text-slate-800">{suppliers.length}</p>
        </div>
        <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
          <p className="flex items-center gap-1 text-xs font-bold uppercase text-slate-400"><Wallet size={14} /> Dettes envers les fournisseurs</p>
          <p className="mt-2 text-2xl font-black text-red-600">{totalDebt.toLocaleString('fr-FR')}</p>
        </div>
        <div className="relative rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Rechercher</p>
          <Search size={16} className="absolute bottom-7 left-8 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom, société, code, e-mail…"
                 className="mt-2 w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-3xl bg-slate-100" />)}
        </div>
      ) : isError ? (
        <div className="rounded-2xl bg-red-50 p-5 text-sm text-red-600">
          {errMsg(error, 'Impossible de charger les fournisseurs.')}{' '}
          <button className="underline" onClick={() => refetch()}>Réessayer</button>
        </div>
      ) : suppliers.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-200 p-10 text-center text-slate-400">
          <Truck className="mx-auto mb-2" size={32} />
          {search ? 'Aucun fournisseur ne correspond à la recherche.' : 'Aucun fournisseur pour le moment.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {suppliers.map((s) => {
            const debt = debtOf.get(s.id) || 0;
            return (
              <div key={s.id} className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm transition-shadow hover:shadow-md">
                <div className="mb-4 flex items-start justify-between">
                  <div className="rounded-2xl bg-blue-50 p-3 text-blue-600"><Truck size={24} /></div>
                  <button onClick={() => openEdit(s)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-50 hover:text-blue-600" title="Modifier">
                    <Edit3 size={18} />
                  </button>
                </div>
                <h3 className="text-lg font-bold text-slate-800">{s.name}</h3>
                {s.company_name && <p className="flex items-center gap-1 text-sm text-slate-500"><Building2 size={14} /> {s.company_name}</p>}
                {s.contact_person && <p className="mb-3 text-xs font-bold uppercase text-slate-400">{s.contact_person}</p>}
                <div className="space-y-2 border-t border-slate-50 pt-4 text-sm text-slate-600">
                  {s.phone && <div className="flex items-center gap-3"><Phone size={16} className="text-slate-400" />{s.phone}</div>}
                  {s.email && <div className="flex items-center gap-3"><Mail size={16} className="text-slate-400" /><span className="truncate">{s.email}</span></div>}
                  {(s.address || s.city) && (
                    <div className="flex items-center gap-3"><MapPin size={16} className="text-slate-400" />{[s.address, s.city].filter(Boolean).join(', ')}</div>
                  )}
                </div>
                {debt > 0 && (
                  <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-600">
                    Dette : {debt.toLocaleString('fr-FR')}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !save.isPending && setForm(null)}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-800">{editing ? 'Modifier le fournisseur' : 'Nouveau fournisseur'}</h2>
              <button onClick={() => setForm(null)} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Nom" required value={form.name} onChange={set('name')} />
              <Field label="Société" value={form.company_name} onChange={set('company_name')} />
              <Field label="Personne de contact" value={form.contact_person} onChange={set('contact_person')} />
              <Field label="Type (grossiste, laboratoire…)" value={form.type_supplier} onChange={set('type_supplier')} />
              <Field label="Téléphone" value={form.phone} onChange={set('phone')} />
              <Field label="Téléphone secondaire" value={form.phone_secondary} onChange={set('phone_secondary')} />
              <Field label="E-mail" type="email" value={form.email} onChange={set('email')} />
              <Field label="Site web" value={form.website} onChange={set('website')} />
              <Field label="Adresse" span2 value={form.address} onChange={set('address')} />
              <Field label="Ville" value={form.city} onChange={set('city')} />
              <Field label="Province" value={form.province} onChange={set('province')} />
              <Field label="Pays" value={form.country} onChange={set('country')} />
              <Field label="Conditions de paiement" value={form.payment_terms} onChange={set('payment_terms')} />
              <Field label="N° d'impôt" value={form.tax_id} onChange={set('tax_id')} />
              <Field label="RCCM" value={form.rccm} onChange={set('rccm')} />
              <Field label="Id. national" value={form.id_nat} onChange={set('id_nat')} />
              <Field label="Banque" value={form.bank_name} onChange={set('bank_name')} />
              <Field label="N° de compte" value={form.bank_account} onChange={set('bank_account')} />
              <Field label="SWIFT" value={form.bank_swift} onChange={set('bank_swift')} />
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-bold text-slate-500">Notes</span>
                <textarea rows={3} value={form.notes ?? ''} onChange={(e) => set('notes')(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500" />
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setForm(null)} disabled={save.isPending} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">Annuler</button>
              <button onClick={() => save.mutate()} disabled={save.isPending}
                      className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60">
                {save.isPending && <Loader2 size={16} className="animate-spin" />} Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
