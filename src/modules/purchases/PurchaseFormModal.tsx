// src/modules/purchases/PurchaseFormModal.tsx
// Formulaire de création d'un achat fournisseur (lignes, remises, TVA, paiement, crédit).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, PackagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import { inventoryService } from '@/services/inventoryService';
import {
  generatePurchaseReference,
  getPurchaseErrorMessage,
  purchaseService,
  type PurchaseCreateInput,
  type PurchaseStatus,
} from '@/services/purchaseService';
import { useToast } from '@/hooks/useToast';
import type { Product } from '@/types/inventory.types';
import QuickProductModal from './QuickProductModal';

interface Props {
  open: boolean;
  onClose: () => void;
  pharmacyId?: string;
  branchId?: string;
  formatPrice: (n: number | string | null | undefined) => string;
}

interface Line {
  key: string;
  product_id: string;
  product_name: string;
  product_code: string;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  tax_percent: number;
  batch_number: string;
  expiry_date: string;
}

const NEW_SUPPLIER = '__new__';
const todayStr = () => new Date().toISOString().slice(0, 10);
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const PAYMENT_METHODS: { value: string; label: string }[] = [
  { value: 'cash', label: 'Espèces' },
  { value: 'bank_transfer', label: 'Virement bancaire' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'check', label: 'Chèque' },
];

const STATUS_OPTIONS: { value: PurchaseStatus; label: string; hint: string }[] = [
  { value: 'completed', label: 'Reçu', hint: 'La marchandise est livrée' },
  { value: 'ordered', label: 'Commandé', hint: 'En attente de livraison' },
  { value: 'draft', label: 'Brouillon', hint: 'Non confirmé' },
];

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none ' +
  'focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-400';
const labelCls = 'mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500';

export default function PurchaseFormModal({ open, onClose, pharmacyId, branchId, formatPrice }: Props) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Référence stable pour toute la durée d'ouverture : un retry ne crée jamais de doublon.
  const reference = useRef(generatePurchaseReference());

  const [supplierChoice, setSupplierChoice] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [invoice, setInvoice] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayStr());
  const [status, setStatus] = useState<PurchaseStatus>('completed');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [dueDate, setDueDate] = useState('');
  const [shipping, setShipping] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  const [isCredit, setIsCredit] = useState(false);
  const [updateStock, setUpdateStock] = useState(true);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);

  // Réinitialisation à chaque ouverture
  useEffect(() => {
    if (!open) return;
    reference.current = generatePurchaseReference();
    setSupplierChoice('');
    setSupplierName('');
    setInvoice('');
    setPurchaseDate(todayStr());
    setStatus('completed');
    setPaymentMethod('cash');
    setDueDate('');
    setShipping(0);
    setAmountPaid(0);
    setIsCredit(false);
    setUpdateStock(true);
    setNotes('');
    setLines([]);
    setSearch('');
    setError(null);
    setQuickOpen(false);
  }, [open]);

  // Anti-rebond de la recherche produit
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data: suppliers = [], isError: suppliersError } = useQuery({
    queryKey: ['purchase-suppliers'],
    queryFn: purchaseService.listSuppliers,
    enabled: open,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const { data: productResults = [], isFetching: searching } = useQuery({
    queryKey: ['purchase-product-search', debouncedSearch, pharmacyId, branchId],
    queryFn: async () => {
      const res = await inventoryService.getProducts({
        search: debouncedSearch,
        pharmacy_id: pharmacyId,
        branch_id: branchId, // uniquement les produits de la branche active
        limit: 12,
      });
      return res.products as Product[];
    },
    enabled: open && debouncedSearch.length >= 2,
  });

  // Si la liste des fournisseurs est indisponible (droits), on bascule en saisie libre
  const freeSupplier = suppliersError || supplierChoice === NEW_SUPPLIER || suppliers.length === 0;

  // -------------------------------------------------------------------------
  // Totaux (même arrondi que le serveur : par ligne, au centime)
  // -------------------------------------------------------------------------
  const totals = useMemo(() => {
    let subtotal = 0;
    let discount = 0;
    let tax = 0;
    for (const l of lines) {
      const sub = round2(l.quantity * l.unit_price);
      const disc = round2((sub * l.discount_percent) / 100);
      const t = round2(((sub - disc) * l.tax_percent) / 100);
      subtotal += sub;
      discount += disc;
      tax += t;
    }
    const total = round2(subtotal - discount + tax + (Number(shipping) || 0));
    return { subtotal: round2(subtotal), discount: round2(discount), tax: round2(tax), total };
  }, [lines, shipping]);

  const received = status === 'completed';
  const paid = Number(amountPaid) || 0;
  const amountDue = Math.max(round2(totals.total - paid), 0);

  // -------------------------------------------------------------------------
  // Lignes
  // -------------------------------------------------------------------------
  const addProduct = (p: Product) => {
    setLines((prev) => {
      const existing = prev.find((l) => l.product_id === String(p.id));
      if (existing) {
        return prev.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key: `${p.id}-${Date.now()}`,
          product_id: String(p.id),
          product_name: p.name,
          product_code: p.code || p.barcode || '',
          quantity: 1,
          unit_price: Number(p.purchase_price) || 0,
          discount_percent: 0,
          tax_percent: p.has_tva ? Number(p.tva_rate) || 0 : 0,
          batch_number: '',
          expiry_date: '',
        },
      ];
    });
    setSearch('');
    setDebouncedSearch('');
  };

  const patchLine = (key: string, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const removeLine = (key: string) => setLines((prev) => prev.filter((l) => l.key !== key));

  // -------------------------------------------------------------------------
  // Validation + envoi
  // -------------------------------------------------------------------------
  const validate = (): string | null => {
    const hasSupplier = freeSupplier ? supplierName.trim() : supplierChoice;
    if (!hasSupplier) return 'Sélectionnez ou saisissez un fournisseur';
    if (lines.length === 0) return 'Ajoutez au moins un produit';
    if (lines.some((l) => !(l.quantity > 0))) return 'Chaque quantité doit être supérieure à 0';
    if (lines.some((l) => l.unit_price < 0)) return 'Un prix unitaire est invalide';
    if (lines.some((l) => l.discount_percent < 0 || l.discount_percent > 100))
      return 'La remise doit être comprise entre 0 et 100 %';
    if (lines.some((l) => l.tax_percent < 0 || l.tax_percent > 100))
      return 'La TVA doit être comprise entre 0 et 100 %';
    if (paid > totals.total) return 'Le montant payé dépasse le total de l’achat';
    if (isCredit && (freeSupplier || !supplierChoice))
      return 'Un achat à crédit nécessite un fournisseur enregistré (sélectionnez-le dans la liste)';
    return null;
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const selected = freeSupplier ? null : suppliers.find((s) => s.id === supplierChoice) || null;
      const payload: PurchaseCreateInput = {
        reference: reference.current,
        supplier_id: selected?.id,
        supplier_name: selected ? selected.name : supplierName.trim(),
        supplier_invoice: invoice.trim() || undefined,
        purchase_date: purchaseDate || undefined,
        payment_due_date: isCredit && dueDate ? dueDate : undefined,
        status,
        payment_method: paymentMethod,
        shipping_cost: Number(shipping) || 0,
        amount_paid: paid,
        is_credit_purchase: isCredit,
        // Le stock n'est pas poussé par ailleurs depuis le web : le serveur l'incrémente (avec mouvement de stock)
        update_stock: received && updateStock,
        notes: notes.trim() || undefined,
        items: lines.map((l) => ({
          product_id: l.product_id,
          product_name: l.product_name,
          product_code: l.product_code || undefined,
          quantity: l.quantity,
          unit_price: l.unit_price,
          discount_percent: l.discount_percent,
          tax_percent: l.tax_percent,
          batch_number: l.batch_number.trim() || undefined,
          expiry_date: l.expiry_date || undefined,
        })),
      };

      const purchase = await purchaseService.create(payload, pharmacyId, branchId);

      // Achat à crédit : création de la dette fournisseur (échec non bloquant, l'achat existe déjà)
      let creditError: string | null = null;
      if (isCredit) {
        if (!purchase.supplier_id) {
          creditError = 'Dette fournisseur non créée : fournisseur non enregistré.';
        } else {
          try {
            await purchaseService.createSupplierCredit(purchase.id);
          } catch (e) {
            creditError = `Achat enregistré, mais la dette fournisseur n’a pas pu être créée (${getPurchaseErrorMessage(e)}).`;
          }
        }
      }
      return { purchase, creditError };
    },
    onSuccess: ({ purchase, creditError }) => {
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      if (received && updateStock) {
        queryClient.invalidateQueries({ queryKey: ['products'] });
        queryClient.invalidateQueries({ queryKey: ['inventory'] });
      }
      toast({
        title: `Achat ${purchase.reference} enregistré`,
        description: creditError ?? undefined,
        variant: creditError ? 'destructive' : undefined,
      });
      onClose();
    },
    onError: (e) => setError(getPurchaseErrorMessage(e, "Impossible d'enregistrer l'achat")),
  });

  const handleSubmit = () => {
    const msg = validate();
    setError(msg);
    if (!msg) mutation.mutate();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 sm:p-8">
      <div className="w-full max-w-5xl rounded-3xl bg-white shadow-2xl">
        {/* En-tête */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-800">Nouvel achat</h2>
            <p className="text-xs text-slate-400">Réf. {reference.current}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Fermer"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-6 px-6 py-5">
          {/* Informations générales */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={labelCls}>Fournisseur *</label>
              {!suppliersError && suppliers.length > 0 && (
                <select
                  className={inputCls}
                  value={supplierChoice}
                  onChange={(e) => setSupplierChoice(e.target.value)}
                >
                  <option value="">— Sélectionner —</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value={NEW_SUPPLIER}>Autre (saisie libre)…</option>
                </select>
              )}
              {freeSupplier && (
                <input
                  className={`${inputCls} ${!suppliersError && suppliers.length > 0 ? 'mt-2' : ''}`}
                  placeholder="Nom du fournisseur"
                  value={supplierName}
                  maxLength={200}
                  onChange={(e) => setSupplierName(e.target.value)}
                />
              )}
            </div>
            <div>
              <label className={labelCls}>N° facture fournisseur</label>
              <input
                className={inputCls}
                value={invoice}
                maxLength={100}
                onChange={(e) => setInvoice(e.target.value)}
                placeholder="Ex. FAC-2026-0412"
              />
            </div>
            <div>
              <label className={labelCls}>Date d’achat</label>
              <input
                type="date"
                className={inputCls}
                value={purchaseDate}
                max={todayStr()}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </div>
          </div>

          {/* Statut */}
          <div>
            <label className={labelCls}>Statut</label>
            <div className="flex flex-wrap gap-2">
              {STATUS_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setStatus(o.value)}
                  className={`rounded-xl border px-4 py-2 text-left text-sm transition-colors ${
                    status === o.value
                      ? 'border-blue-500 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="block font-bold">{o.label}</span>
                  <span className="block text-xs opacity-70">{o.hint}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Produits */}
          <div>
            <label className={labelCls}>Produits *</label>
            <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                className={`${inputCls} pl-9`}
                placeholder="Rechercher un produit (nom, code, code-barres)…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {debouncedSearch.length >= 2 && (
                <div className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                  {searching && (
                    <div className="flex items-center gap-2 px-3 py-3 text-sm text-slate-400">
                      <Loader2 size={14} className="animate-spin" /> Recherche…
                    </div>
                  )}
                  {!searching && productResults.length === 0 && (
                    <div className="px-3 py-3 text-sm text-slate-400">Aucun produit trouvé</div>
                  )}
                  {productResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProduct(p)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-blue-50"
                    >
                      <span>
                        <span className="block text-sm font-semibold text-slate-800">{p.name}</span>
                        <span className="block text-xs text-slate-400">
                          {p.code} · Stock : {p.quantity}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 text-xs text-slate-500">
                        {formatPrice(p.purchase_price)}
                        <Plus size={14} className="text-blue-600" />
                      </span>
                    </button>
                  ))}
                  {!searching && (
                    <button
                      type="button"
                      onClick={() => setQuickOpen(true)}
                      className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2.5 text-left text-sm font-bold text-blue-600 hover:bg-blue-50"
                    >
                      <PackagePlus size={16} />
                      {productResults.length === 0
                        ? `Créer « ${debouncedSearch} » comme nouveau produit`
                        : 'Le produit n’est pas dans la liste ? Créer un nouveau produit'}
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              className="flex items-center gap-2 whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-bold text-blue-700 hover:bg-blue-100"
            >
              <PackagePlus size={16} />
              <span className="hidden sm:inline">Nouveau produit</span>
            </button>
            </div>

            {lines.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400">
                Recherchez un produit pour l’ajouter à l’achat
              </div>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-100">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Produit</th>
                      <th className="w-24 px-2 py-2 text-right">Qté</th>
                      <th className="w-32 px-2 py-2 text-right">Prix unit.</th>
                      <th className="w-20 px-2 py-2 text-right">Rem. %</th>
                      <th className="w-20 px-2 py-2 text-right">TVA %</th>
                      <th className="w-32 px-2 py-2 text-left">Lot</th>
                      <th className="w-36 px-2 py-2 text-left">Péremption</th>
                      <th className="w-28 px-2 py-2 text-right">Total</th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {lines.map((l) => {
                      const sub = round2(l.quantity * l.unit_price);
                      const disc = round2((sub * l.discount_percent) / 100);
                      const lineTotal = round2(sub - disc + ((sub - disc) * l.tax_percent) / 100);
                      return (
                        <tr key={l.key}>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-800">{l.product_name}</div>
                            <div className="text-xs text-slate-400">{l.product_code}</div>
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={1}
                              step={1}
                              className={`${inputCls} text-right`}
                              value={l.quantity}
                              onChange={(e) => patchLine(l.key, { quantity: Number(e.target.value) })}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              className={`${inputCls} text-right`}
                              value={l.unit_price}
                              onChange={(e) => patchLine(l.key, { unit_price: Number(e.target.value) })}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              className={`${inputCls} text-right`}
                              value={l.discount_percent}
                              onChange={(e) => patchLine(l.key, { discount_percent: Number(e.target.value) })}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              className={`${inputCls} text-right`}
                              value={l.tax_percent}
                              onChange={(e) => patchLine(l.key, { tax_percent: Number(e.target.value) })}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              className={inputCls}
                              value={l.batch_number}
                              placeholder="N° lot"
                              onChange={(e) => patchLine(l.key, { batch_number: e.target.value })}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="date"
                              className={inputCls}
                              value={l.expiry_date}
                              onChange={(e) => patchLine(l.key, { expiry_date: e.target.value })}
                            />
                          </td>
                          <td className="px-2 py-2 text-right font-bold text-slate-800">
                            {formatPrice(lineTotal)}
                          </td>
                          <td className="px-2 py-2">
                            <button
                              type="button"
                              onClick={() => removeLine(l.key)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500"
                              aria-label="Retirer le produit"
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Paiement + récapitulatif */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Mode de paiement</label>
                  <select
                    className={inputCls}
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Frais de livraison</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    className={`${inputCls} text-right`}
                    value={shipping}
                    onChange={(e) => setShipping(Number(e.target.value))}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Montant payé</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    className={`${inputCls} text-right`}
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(Number(e.target.value))}
                  />
                  <button
                    type="button"
                    onClick={() => setAmountPaid(totals.total)}
                    className="whitespace-nowrap rounded-xl border border-slate-200 px-3 text-xs font-bold text-blue-600 hover:bg-blue-50"
                  >
                    Tout payer
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-100 p-3 hover:bg-slate-50">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={isCredit}
                  onChange={(e) => setIsCredit(e.target.checked)}
                />
                <span>
                  <span className="block text-sm font-bold text-slate-800">Achat à crédit</span>
                  <span className="block text-xs text-slate-400">
                    Le solde restant est enregistré comme dette envers le fournisseur
                    {' '}(fournisseur enregistré requis).
                  </span>
                </span>
              </label>
              {isCredit && (
                <div>
                  <label className={labelCls}>Échéance de paiement</label>
                  <input
                    type="date"
                    className={inputCls}
                    value={dueDate}
                    min={purchaseDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
              )}

              {received && (
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-100 p-3 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={updateStock}
                    onChange={(e) => setUpdateStock(e.target.checked)}
                  />
                  <span>
                    <span className="block text-sm font-bold text-slate-800">Mettre à jour le stock</span>
                    <span className="block text-xs text-slate-400">
                      Ajoute les quantités reçues au stock et enregistre un mouvement d’entrée.
                    </span>
                  </span>
                </label>
              )}

              <div>
                <label className={labelCls}>Notes</label>
                <textarea
                  rows={2}
                  className={inputCls}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="h-fit rounded-2xl bg-slate-50 p-5">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Récapitulatif</h3>
              <dl className="space-y-2 text-sm">
                <Row label="Sous-total" value={formatPrice(totals.subtotal)} />
                {totals.discount > 0 && <Row label="Remises" value={`− ${formatPrice(totals.discount)}`} />}
                {totals.tax > 0 && <Row label="TVA" value={formatPrice(totals.tax)} />}
                {Number(shipping) > 0 && <Row label="Livraison" value={formatPrice(Number(shipping))} />}
                <div className="border-t border-slate-200 pt-2">
                  <Row label="Total" value={formatPrice(totals.total)} strong />
                </div>
                <Row label="Payé" value={formatPrice(paid)} />
                <Row
                  label="Reste à payer"
                  value={formatPrice(amountDue)}
                  className={amountDue > 0 ? 'text-amber-600' : 'text-emerald-600'}
                  strong
                />
              </dl>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">
              {error}
            </div>
          )}
        </div>

        {/* Pied */}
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
            Enregistrer l’achat
          </button>
        </div>
      </div>

      <QuickProductModal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        initialSearch={search}
        pharmacyId={pharmacyId}
        branchId={branchId}
        onCreated={addProduct}
      />
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  className = '',
}: {
  label: string;
  value: string;
  strong?: boolean;
  className?: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-slate-500">{label}</dt>
      <dd className={strong ? 'text-base font-bold text-slate-800' : 'font-semibold text-slate-700'}>
        <span className={className}>{value}</span>
      </dd>
    </div>
  );
}
