// src/modules/purchases/QuickProductModal.tsx
// Création rapide d'un produit inconnu depuis le formulaire d'achat.
// Le produit est créé dans la branche active avec un stock à 0 : c'est l'achat
// (« Mettre à jour le stock ») qui ajoutera ensuite les quantités reçues.
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { inventoryService } from '@/services/inventoryService';
import { getPurchaseErrorMessage } from '@/services/purchaseService';
import type { Product, ProductCreate } from '@/types/inventory.types';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Texte saisi dans la recherche : pré-remplit le nom (ou le code-barres s'il est numérique) */
  initialSearch?: string;
  pharmacyId?: string;
  branchId?: string;
  /** Appelé avec le produit créé, pour l'ajouter aux lignes de l'achat */
  onCreated: (product: Product) => void;
}

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none ' +
  'focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-400';
const labelCls = 'mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500';

const looksLikeBarcode = (s: string) => /^\d{6,}$/.test(s.trim());

/** Code interne généré si l'utilisateur n'en saisit pas (le code est obligatoire côté API). */
const generateCode = () => {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, '0');
  return `P-${ymd}-${rand}`;
};

/** L'API peut renvoyer le produit tel quel ou enveloppé ({ data } / { product }). */
const extractProduct = (res: unknown): Product | null => {
  const r = res as { data?: Product; product?: Product; id?: string } | null;
  if (!r) return null;
  if (r.data?.id) return r.data;
  if (r.product?.id) return r.product;
  if (r.id) return r as unknown as Product;
  return null;
};

export default function QuickProductModal({
  open,
  onClose,
  initialSearch = '',
  pharmacyId,
  branchId,
  onCreated,
}: Props) {
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState('');
  const [purchasePrice, setPurchasePrice] = useState(0);
  const [sellingPrice, setSellingPrice] = useState(0);
  const [hasTva, setHasTva] = useState(false);
  const [tvaRate, setTvaRate] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Pré-remplissage à chaque ouverture
  useEffect(() => {
    if (!open) return;
    const s = initialSearch.trim();
    setName(looksLikeBarcode(s) ? '' : s);
    setBarcode(looksLikeBarcode(s) ? s : '');
    setCode('');
    setCategoryId('');
    setUnit('');
    setPurchasePrice(0);
    setSellingPrice(0);
    setHasTva(false);
    setTvaRate(0);
    setError(null);
  }, [open, initialSearch]);

  const { data: categories = [] } = useQuery({
    queryKey: ['purchase-quick-categories'],
    queryFn: () => inventoryService.getSimpleCategories(),
    enabled: open,
    staleTime: 10 * 60 * 1000,
  });

  const mutation = useMutation({
    mutationFn: async () => {
      const payload: ProductCreate = {
        name: name.trim(),
        code: code.trim() || barcode.trim() || generateCode(),
        barcode: barcode.trim() || undefined,
        category_id: categoryId || undefined,
        unit: unit.trim() || undefined,
        purchase_price: Number(purchasePrice) || 0,
        selling_price: Number(sellingPrice) > 0 ? Number(sellingPrice) : undefined,
        has_tva: hasTva,
        tva_rate: hasTva ? Number(tvaRate) || 0 : 0,
        quantity: 0, // le stock sera ajouté par l'achat lui-même
        is_active: true,
        pharmacy_id: pharmacyId,
        branch_id: branchId, // le produit appartient à la branche active
      };
      const res = await inventoryService.createProduct(payload);
      const product = extractProduct(res);
      if (!product) throw new Error('Produit créé mais réponse inattendue du serveur');
      return product;
    },
    onSuccess: (product) => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      onCreated(product);
      onClose();
    },
    onError: (e) => setError(getPurchaseErrorMessage(e, 'Impossible de créer le produit')),
  });

  const handleSubmit = () => {
    if (!name.trim()) return setError('Le nom du produit est obligatoire');
    if (!(Number(purchasePrice) > 0)) return setError("Saisissez le prix d'achat");
    if (hasTva && (Number(tvaRate) < 0 || Number(tvaRate) > 100))
      return setError('La TVA doit être comprise entre 0 et 100 %');
    setError(null);
    mutation.mutate();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 sm:p-8">
      <div className="w-full max-w-xl rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-800">Nouveau produit</h2>
            <p className="text-xs text-slate-400">
              Créé dans la branche active, stock à 0 : l’achat ajoutera les quantités reçues.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Fermer"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div>
            <label className={labelCls}>Nom du produit *</label>
            <input
              className={inputCls}
              value={name}
              maxLength={200}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Paracétamol 500 mg"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Code</label>
              <input
                className={inputCls}
                value={code}
                maxLength={100}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Généré si vide"
              />
            </div>
            <div>
              <label className={labelCls}>Code-barres</label>
              <input
                className={inputCls}
                value={barcode}
                maxLength={100}
                onChange={(e) => setBarcode(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Catégorie</label>
              <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">— Aucune —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Unité</label>
              <input
                className={inputCls}
                value={unit}
                maxLength={50}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Boîte, flacon, plaquette…"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Prix d’achat *</label>
              <input
                type="number"
                min={0}
                step="any"
                className={`${inputCls} text-right`}
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(Number(e.target.value))}
              />
            </div>
            <div>
              <label className={labelCls}>Prix de vente</label>
              <input
                type="number"
                min={0}
                step="any"
                className={`${inputCls} text-right`}
                value={sellingPrice}
                onChange={(e) => setSellingPrice(Number(e.target.value))}
              />
              <p className="mt-1 text-xs text-slate-400">Laisser à 0 pour le définir plus tard dans le stock.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-100 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
              <input type="checkbox" checked={hasTva} onChange={(e) => setHasTva(e.target.checked)} />
              Soumis à la TVA
            </label>
            {hasTva && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  className={`${inputCls} w-24 text-right`}
                  value={tvaRate}
                  onChange={(e) => setTvaRate(Number(e.target.value))}
                />
                <span className="text-sm text-slate-500">%</span>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
          <button
            onClick={onClose}
            disabled={mutation.isPending}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            onClick={handleSubmit}
            disabled={mutation.isPending}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {mutation.isPending && <Loader2 size={16} className="animate-spin" />}
            Créer et ajouter à l’achat
          </button>
        </div>
      </div>
    </div>
  );
}
