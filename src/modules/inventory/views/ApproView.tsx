// modules/inventory/views/ApproView.tsx
// Approvisionnement : seul point d'entrée pour AUGMENTER le stock d'un produit existant.
//  - repère les produits en rupture / stock bas de la branche active ;
//  - crée une commande fournisseur (livraison à venir) ou une réception immédiate ;
//  - réceptionne (totalement ou partiellement) : le serveur incrémente le stock et trace le mouvement ;
//  - annule une commande non livrée.
// S'appuie sur l'API /purchases (branche active envoyée via X-Branch-ID).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Clock,
  PackageCheck,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import { inventoryService } from '@/services/inventoryService';
import {
  generatePurchaseReference,
  getPurchaseErrorMessage,
  purchaseService,
  type Purchase,
  type PurchaseItem,
  type PurchaseSupplier,
} from '@/services/purchaseService';
import { usePharmacyConfig } from '@/hooks/usePharmacyConfig';
import type { Product } from '@/types/inventory.types';

interface ApproViewProps {
  pharmacyId?: string;
  branchId?: string;
}

type TabId = 'ordered' | 'partial' | 'completed' | 'cancelled';

const TABS: { id: TabId; label: string; statuses: string[]; icon: typeof Clock }[] = [
  { id: 'ordered', label: 'En commande', statuses: ['draft', 'ordered'], icon: Clock },
  { id: 'partial', label: 'Reçues partiellement', statuses: ['partial'], icon: Truck },
  { id: 'completed', label: 'Reçues', statuses: ['received', 'completed'], icon: PackageCheck },
  { id: 'cancelled', label: 'Annulées', statuses: ['cancelled'], icon: XCircle },
];

interface DraftLine {
  product_id: string;
  product_name: string;
  product_code: string;
  current_stock: number;
  quantity: number;
  unit_price: number;
  batch_number: string;
  expiry_date: string;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const fmtDate = (value?: string | null) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('fr-FR');
};

const toNum = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Quantité conseillée : remonter au double du seuil minimum (au moins 1). */
const suggestedQty = (p: Product) => {
  const target = Math.max(toNum(p.minimum_stock), toNum(p.alert_threshold)) * 2;
  return Math.max(1, Math.ceil(target - toNum(p.quantity)));
};

const lineFromProduct = (p: Product, quantity?: number): DraftLine => ({
  product_id: String(p.id),
  product_name: p.name,
  product_code: p.code ?? '',
  current_stock: toNum(p.quantity),
  quantity: quantity ?? suggestedQty(p),
  unit_price: toNum(p.purchase_price),
  batch_number: '',
  expiry_date: '',
});

export default function ApproView({ pharmacyId, branchId }: ApproViewProps) {
  const queryClient = useQueryClient();
  const { formatPrice } = usePharmacyConfig(pharmacyId);

  const [activeTab, setActiveTab] = useState<TabId>('ordered');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [formLines, setFormLines] = useState<DraftLine[] | null>(null); // non null = formulaire ouvert
  const [receiving, setReceiving] = useState<Purchase | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const scopeKey = [pharmacyId ?? '', branchId ?? ''];

  // ---------------------------------------------------------------- données
  const purchasesQuery = useQuery({
    queryKey: ['appro-purchases', ...scopeKey],
    queryFn: () => purchaseService.list({ limit: 500 }, pharmacyId, branchId),
    enabled: Boolean(pharmacyId),
  });

  const toReorderQuery = useQuery({
    queryKey: ['appro-to-reorder', ...scopeKey],
    enabled: Boolean(pharmacyId),
    queryFn: async () => {
      const base = { pharmacy_id: pharmacyId, branch_id: branchId, limit: 200, sort_by: 'quantity', sort_order: 'asc' } as const;
      const [out, low] = await Promise.all([
        inventoryService.getProducts({ ...base, stock_status: 'out_of_stock' } as never),
        inventoryService.getProducts({ ...base, stock_status: 'low_stock' } as never),
      ]);
      const map = new Map<string, Product>();
      [...(out.products ?? []), ...(low.products ?? [])].forEach((p) => map.set(String(p.id), p));
      return Array.from(map.values());
    },
  });

  const purchases = purchasesQuery.data ?? [];
  const toReorder = toReorderQuery.data ?? [];

  // Produits déjà couverts par une commande en cours : on ne les propose plus en doublon
  const pendingProductIds = useMemo(() => {
    const ids = new Set<string>();
    purchases
      .filter((p) => ['draft', 'ordered', 'partial'].includes(p.status))
      .forEach((p) => p.items.forEach((i) => toNum(i.quantity_pending) > 0 && ids.add(i.product_id)));
    return ids;
  }, [purchases]);

  const byTab = useMemo(() => {
    const result: Record<TabId, Purchase[]> = { ordered: [], partial: [], completed: [], cancelled: [] };
    purchases.forEach((p) => {
      const tab = TABS.find((t) => t.statuses.includes(p.status));
      if (tab) result[tab.id].push(p);
    });
    return result;
  }, [purchases]);

  const refreshAll = () =>
    Promise.all(
      [
        'appro-purchases',
        'appro-to-reorder',
        'products',
        'products-global-stats',
        'stock-stats',
        'stock-alerts',
        'stock-movements',
        'purchases',
      ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );

  const flash = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 6000);
  };

  // --------------------------------------------------------------- mutations
  const cancelMutation = useMutation({
    mutationFn: (id: string) => purchaseService.cancel(id, pharmacyId, branchId),
    onSuccess: async (p) => {
      await refreshAll();
      flash('success', `Commande ${p.reference} annulée.`);
    },
    onError: (e) => flash('error', getPurchaseErrorMessage(e, "Annulation impossible")),
  });

  const handleCancel = (p: Purchase) => {
    if (window.confirm(`Annuler la commande ${p.reference} ? Le stock ne sera pas modifié.`)) {
      cancelMutation.mutate(p.id);
    }
  };

  // ----------------------------------------------------------------- rendu
  const openFormWithSelection = () => {
    const lines = toReorder.filter((p) => selectedIds.includes(String(p.id))).map((p) => lineFromProduct(p));
    setFormLines(lines);
  };

  const toggleSelected = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const reorderable = toReorder.filter((p) => !pendingProductIds.has(String(p.id)));
  const allSelected = reorderable.length > 0 && reorderable.every((p) => selectedIds.includes(String(p.id)));

  if (!pharmacyId) {
    return <div className="py-12 text-center text-slate-500">Aucune pharmacie / branche active.</div>;
  }

  const list = byTab[activeTab];

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Approvisionnement</h2>
          <p className="text-sm text-slate-500">
            Seul endroit où le stock des produits augmente : commandez, puis réceptionnez les livraisons.
          </p>
        </div>
        <button
          onClick={() => setFormLines([])}
          className="flex items-center gap-2 px-4 py-2 bg-medical text-white rounded-lg hover:bg-medical-dark"
        >
          <Plus size={18} />
          Nouvel approvisionnement
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            notice.type === 'success'
              ? 'border-green-200 bg-green-50 text-green-700'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Produits à réapprovisionner */}
      <section className="bg-white rounded-xl border border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
          <div className="flex items-center gap-2 text-amber-700">
            <AlertTriangle size={18} />
            <h3 className="font-semibold">Produits à réapprovisionner</h3>
            <span className="text-xs bg-amber-100 text-amber-700 rounded-full px-2 py-0.5">{reorderable.length}</span>
          </div>
          <button
            onClick={openFormWithSelection}
            disabled={selectedIds.length === 0}
            className="flex items-center gap-2 px-3 py-1.5 text-sm bg-medical text-white rounded-lg disabled:opacity-50"
          >
            <PackagePlus size={15} />
            Commander la sélection ({selectedIds.length})
          </button>
        </div>
        {toReorderQuery.isLoading ? (
          <div className="py-8 text-center text-sm text-slate-400">Chargement…</div>
        ) : reorderable.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            Aucun produit en rupture ou en stock bas sans commande en cours.
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            <label className="flex items-center gap-3 px-4 py-2 text-xs text-slate-500 bg-slate-50">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(e) => setSelectedIds(e.target.checked ? reorderable.map((p) => String(p.id)) : [])}
                className="rounded"
              />
              Tout sélectionner
            </label>
            {reorderable.map((p) => {
              const out = toNum(p.quantity) <= 0;
              return (
                <label key={String(p.id)} className="flex items-center gap-3 px-4 py-2 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(String(p.id))}
                    onChange={() => toggleSelected(String(p.id))}
                    className="rounded"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{p.name}</p>
                    <p className="text-xs text-slate-500">
                      Stock : {toNum(p.quantity)} · Seuil : {toNum(p.alert_threshold)}
                    </p>
                  </div>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full ${
                      out ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {out ? 'Rupture' : 'Stock bas'}
                  </span>
                  <span className="text-xs text-slate-500 w-24 text-right">Conseillé : {suggestedQty(p)}</span>
                </label>
              );
            })}
          </div>
        )}
      </section>

      {/* Onglets */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.id ? 'text-medical border-b-2 border-medical' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <tab.icon size={16} />
            {tab.label}
            <span className="bg-slate-100 text-slate-600 text-xs px-1.5 py-0.5 rounded-full">{byTab[tab.id].length}</span>
          </button>
        ))}
      </div>

      {/* Liste */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {purchasesQuery.isLoading ? (
          <div className="py-12 text-center text-slate-400">Chargement…</div>
        ) : purchasesQuery.isError ? (
          <div className="py-12 text-center text-red-600 text-sm">
            {getPurchaseErrorMessage(purchasesQuery.error, 'Impossible de charger les approvisionnements')}
          </div>
        ) : list.length === 0 ? (
          <div className="text-center py-12 text-slate-400">
            <Truck size={44} className="mx-auto mb-3 opacity-30" />
            <p>Aucun approvisionnement dans cette catégorie</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {list.map((p) => {
              const open = expanded === p.id;
              const pending = p.items.reduce((s, i) => s + toNum(i.quantity_pending), 0);
              const canReceive = ['draft', 'ordered', 'partial'].includes(p.status);
              const canCancel = ['draft', 'ordered'].includes(p.status);
              return (
                <div key={p.id}>
                  <div className="flex flex-wrap items-center gap-3 p-4 hover:bg-slate-50">
                    <button
                      onClick={() => setExpanded(open ? null : p.id)}
                      className="p-1 text-slate-400 hover:text-slate-600"
                      aria-label="Détails"
                    >
                      {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </button>
                    <div className="flex-1 min-w-[200px]">
                      <p className="font-medium text-slate-800">
                        {p.reference} <span className="text-slate-400 font-normal">· {p.supplier_name}</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {fmtDate(p.purchase_date)} · {p.items.length} produit(s)
                        {pending > 0 && canReceive ? ` · ${pending} unité(s) à recevoir` : ''}
                        {p.delivery_date && ['partial', 'completed', 'received'].includes(p.status)
                          ? ` · livré le ${fmtDate(p.delivery_date)}`
                          : ''}
                      </p>
                    </div>
                    <p className="font-semibold text-slate-800">{formatPrice(p.total_amount)}</p>
                    <div className="flex gap-2">
                      {canReceive && (
                        <button
                          onClick={() => setReceiving(p)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700"
                        >
                          <CheckCircle size={15} />
                          Réceptionner
                        </button>
                      )}
                      {canCancel && (
                        <button
                          onClick={() => handleCancel(p)}
                          disabled={cancelMutation.isPending}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-red-200 text-red-600 rounded-lg hover:bg-red-50 disabled:opacity-50"
                        >
                          <XCircle size={15} />
                          Annuler
                        </button>
                      )}
                    </div>
                  </div>
                  {open && (
                    <div className="bg-slate-50 px-4 pb-4 overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs text-slate-500">
                            <th className="py-2">Produit</th>
                            <th className="py-2 text-right">Commandé</th>
                            <th className="py-2 text-right">Reçu</th>
                            <th className="py-2 text-right">Reste</th>
                            <th className="py-2 text-right">Prix unit.</th>
                            <th className="py-2">Lot / Exp.</th>
                          </tr>
                        </thead>
                        <tbody>
                          {p.items.map((i) => (
                            <tr key={i.id} className="border-t border-slate-200">
                              <td className="py-2">{i.product_name}</td>
                              <td className="py-2 text-right">{toNum(i.quantity_ordered)}</td>
                              <td className="py-2 text-right">{toNum(i.quantity_received)}</td>
                              <td className="py-2 text-right">{toNum(i.quantity_pending)}</td>
                              <td className="py-2 text-right">{formatPrice(i.unit_price)}</td>
                              <td className="py-2 text-slate-500">
                                {[i.batch_number, i.expiry_date ? fmtDate(i.expiry_date) : ''].filter(Boolean).join(' · ') || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {p.notes && <p className="mt-2 text-xs text-slate-500">Notes : {p.notes}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {formLines !== null && (
        <ApproFormModal
          initialLines={formLines}
          pharmacyId={pharmacyId}
          branchId={branchId}
          onClose={() => setFormLines(null)}
          onDone={async (message) => {
            setFormLines(null);
            setSelectedIds([]);
            await refreshAll();
            flash('success', message);
          }}
        />
      )}

      {receiving && (
        <ReceiveModal
          purchase={receiving}
          pharmacyId={pharmacyId}
          branchId={branchId}
          onClose={() => setReceiving(null)}
          onDone={async (message) => {
            setReceiving(null);
            await refreshAll();
            flash('success', message);
          }}
        />
      )}
    </div>
  );
}

// =============================================================================
// Création d'un approvisionnement
// =============================================================================

interface ApproFormModalProps {
  initialLines: DraftLine[];
  pharmacyId?: string;
  branchId?: string;
  onClose: () => void;
  onDone: (message: string) => void | Promise<void>;
}

function ApproFormModal({ initialLines, pharmacyId, branchId, onClose, onDone }: ApproFormModalProps) {
  const { formatPrice } = usePharmacyConfig(pharmacyId);
  const reference = useRef(generatePurchaseReference()); // idempotence : même référence si double-clic
  const [lines, setLines] = useState<DraftLine[]>(initialLines);
  const [mode, setMode] = useState<'order' | 'receive'>('order');
  const [supplierChoice, setSupplierChoice] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [invoice, setInvoice] = useState('');
  const [date, setDate] = useState(today());
  const [paid, setPaid] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Recherche de produit
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(term.trim()), 300);
    return () => window.clearTimeout(t);
  }, [term]);

  const { data: suppliers = [] } = useQuery<PurchaseSupplier[]>({
    queryKey: ['appro-suppliers'],
    queryFn: () => purchaseService.listSuppliers(),
    staleTime: 5 * 60 * 1000,
  });

  const { data: results = [], isFetching } = useQuery({
    queryKey: ['appro-product-search', pharmacyId, branchId, debounced],
    enabled: debounced.length >= 2,
    queryFn: async () => {
      const r = await inventoryService.getProducts({
        pharmacy_id: pharmacyId,
        branch_id: branchId,
        search: debounced,
        limit: 15,
      } as never);
      return r.products ?? [];
    },
  });

  const addProduct = (p: Product) => {
    setLines((prev) =>
      prev.some((l) => l.product_id === String(p.id))
        ? prev
        : [...prev, lineFromProduct(p, Math.max(1, suggestedQty(p)))],
    );
    setTerm('');
  };

  const patchLine = (id: string, patch: Partial<DraftLine>) =>
    setLines((prev) => prev.map((l) => (l.product_id === id ? { ...l, ...patch } : l)));

  const total = lines.reduce((s, l) => s + l.quantity * l.unit_price, 0);

  const mutation = useMutation({
    mutationFn: async () => {
      const supplier = suppliers.find((s) => s.id === supplierChoice);
      return purchaseService.create(
        {
          reference: reference.current,
          supplier_id: supplier?.id,
          supplier_name: supplier ? supplier.name : supplierName.trim(),
          supplier_invoice: invoice.trim() || undefined,
          purchase_date: date || undefined,
          status: mode === 'receive' ? 'completed' : 'ordered',
          update_stock: mode === 'receive', // réception immédiate : le serveur incrémente le stock
          amount_paid: Math.min(toNum(paid), total),
          notes: notes.trim() || undefined,
          items: lines.map((l) => ({
            product_id: l.product_id,
            product_name: l.product_name,
            product_code: l.product_code || undefined,
            quantity: l.quantity,
            unit_price: l.unit_price,
            batch_number: l.batch_number.trim() || undefined,
            expiry_date: l.expiry_date || undefined,
          })),
        },
        pharmacyId,
        branchId,
      );
    },
    onSuccess: (p) =>
      onDone(
        mode === 'receive'
          ? `Approvisionnement ${p.reference} enregistré : le stock a été mis à jour.`
          : `Commande ${p.reference} créée. Réceptionnez-la à la livraison pour mettre le stock à jour.`,
      ),
    onError: (e) => setError(getPurchaseErrorMessage(e, "Impossible d'enregistrer l'approvisionnement")),
  });

  const submit = () => {
    setError(null);
    if (!supplierChoice && !supplierName.trim()) return setError('Sélectionnez ou saisissez un fournisseur');
    if (lines.length === 0) return setError('Ajoutez au moins un produit');
    if (lines.some((l) => !Number.isInteger(l.quantity) || l.quantity <= 0))
      return setError('Chaque quantité doit être un entier supérieur à 0');
    if (lines.some((l) => l.unit_price < 0)) return setError('Un prix unitaire est invalide');
    mutation.mutate();
  };

  const inputCls = 'w-full px-2 py-1.5 border border-slate-200 rounded-lg text-sm';

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col">
        <div className="border-b border-slate-200 px-6 py-4 flex justify-between items-center">
          <h3 className="text-lg font-bold">Nouvel approvisionnement</h3>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg" aria-label="Fermer">
            <XCircle size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Mode */}
          <div className="grid sm:grid-cols-2 gap-3">
            {(
              [
                ['order', 'Commande fournisseur', 'Livraison à venir. Le stock augmentera à la réception.'],
                ['receive', 'Réception immédiate', 'Marchandise déjà livrée. Le stock augmente tout de suite.'],
              ] as const
            ).map(([value, title, hint]) => (
              <label
                key={value}
                className={`cursor-pointer rounded-xl border p-3 ${
                  mode === value ? 'border-medical bg-medical/5' : 'border-slate-200'
                }`}
              >
                <input type="radio" className="sr-only" checked={mode === value} onChange={() => setMode(value)} />
                <p className="font-medium text-sm">{title}</p>
                <p className="text-xs text-slate-500">{hint}</p>
              </label>
            ))}
          </div>

          {/* Fournisseur */}
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="text-sm font-medium text-slate-700">Fournisseur</label>
              <select
                value={supplierChoice}
                onChange={(e) => setSupplierChoice(e.target.value)}
                className={`${inputCls} mt-1`}
              >
                <option value="">— Autre / saisie libre —</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {!supplierChoice && (
                <input
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Nom du fournisseur"
                  className={`${inputCls} mt-2`}
                />
              )}
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700">N° facture / bon</label>
              <input value={invoice} onChange={(e) => setInvoice(e.target.value)} className={`${inputCls} mt-1`} />
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700">Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} mt-1`} />
            </div>
          </div>

          {/* Ajout de produit */}
          <div className="relative">
            <label className="text-sm font-medium text-slate-700">Ajouter un produit</label>
            <div className="relative mt-1">
              <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Nom, code ou code-barres (2 caractères min.)"
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            {debounced.length >= 2 && (
              <div className="absolute z-10 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg">
                {isFetching ? (
                  <p className="p-3 text-sm text-slate-400">Recherche…</p>
                ) : results.length === 0 ? (
                  <p className="p-3 text-sm text-slate-400">Aucun produit trouvé</p>
                ) : (
                  results.map((p) => (
                    <button
                      key={String(p.id)}
                      onClick={() => addProduct(p)}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 text-sm flex justify-between gap-3"
                    >
                      <span className="truncate">{p.name}</span>
                      <span className="text-xs text-slate-500 shrink-0">Stock : {toNum(p.quantity)}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Lignes */}
          {lines.length === 0 ? (
            <p className="text-center text-sm text-slate-400 py-6 border border-dashed border-slate-200 rounded-xl">
              Aucun produit ajouté
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="py-2">Produit</th>
                    <th className="py-2 w-24">Quantité</th>
                    <th className="py-2 w-32">Prix d'achat</th>
                    <th className="py-2 w-32">N° de lot</th>
                    <th className="py-2 w-36">Péremption</th>
                    <th className="py-2 w-28 text-right">Total</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.product_id} className="border-t border-slate-100 align-top">
                      <td className="py-2 pr-2">
                        <p className="font-medium">{l.product_name}</p>
                        <p className="text-xs text-slate-400">Stock actuel : {l.current_stock}</p>
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={l.quantity}
                          onChange={(e) => patchLine(l.product_id, { quantity: Math.floor(toNum(e.target.value)) })}
                          className={inputCls}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={l.unit_price}
                          onChange={(e) => patchLine(l.product_id, { unit_price: toNum(e.target.value) })}
                          className={inputCls}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          value={l.batch_number}
                          onChange={(e) => patchLine(l.product_id, { batch_number: e.target.value })}
                          className={inputCls}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          type="date"
                          value={l.expiry_date}
                          onChange={(e) => patchLine(l.product_id, { expiry_date: e.target.value })}
                          className={inputCls}
                        />
                      </td>
                      <td className="py-2 text-right font-medium">{formatPrice(l.quantity * l.unit_price)}</td>
                      <td className="py-2 pl-1">
                        <button
                          onClick={() => setLines((prev) => prev.filter((x) => x.product_id !== l.product_id))}
                          className="p-1 text-red-500 hover:bg-red-50 rounded"
                          aria-label="Retirer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-slate-700">Montant déjà payé (optionnel)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
                className={`${inputCls} mt-1`}
              />
              <p className="text-xs text-slate-400 mt-1">Pour une dette fournisseur, utilisez le module Achats.</p>
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700">Notes</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className={`${inputCls} mt-1`}
              />
            </div>
          </div>

          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        </div>

        <div className="border-t border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            Total : <span className="font-bold text-slate-800">{formatPrice(total)}</span>
          </p>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 border rounded-lg">
              Annuler
            </button>
            <button
              onClick={submit}
              disabled={mutation.isPending}
              className="px-4 py-2 bg-medical text-white rounded-lg disabled:opacity-50"
            >
              {mutation.isPending ? 'Enregistrement…' : mode === 'receive' ? 'Enregistrer et mettre à jour le stock' : 'Créer la commande'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Réception d'une commande
// =============================================================================

interface ReceiveModalProps {
  purchase: Purchase;
  pharmacyId?: string;
  branchId?: string;
  onClose: () => void;
  onDone: (message: string) => void | Promise<void>;
}

interface ReceiveLine {
  item: PurchaseItem;
  qty: number;
  batch: string;
  expiry: string;
}

function ReceiveModal({ purchase, pharmacyId, branchId, onClose, onDone }: ReceiveModalProps) {
  const pendingItems = purchase.items.filter((i) => toNum(i.quantity_pending) > 0);
  const [lines, setLines] = useState<ReceiveLine[]>(
    pendingItems.map((item) => ({
      item,
      qty: toNum(item.quantity_pending),
      batch: item.batch_number ?? '',
      expiry: item.expiry_date ?? '',
    })),
  );
  const [updatePrice, setUpdatePrice] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const patch = (id: string, p: Partial<ReceiveLine>) =>
    setLines((prev) => prev.map((l) => (l.item.id === id ? { ...l, ...p } : l)));

  const mutation = useMutation({
    mutationFn: () =>
      purchaseService.receive(
        purchase.id,
        {
          update_purchase_price: updatePrice,
          items: lines
            .filter((l) => l.qty > 0)
            .map((l) => ({
              item_id: l.item.id,
              quantity_received: l.qty,
              batch_number: l.batch.trim() || undefined,
              expiry_date: l.expiry || undefined,
            })),
        },
        pharmacyId,
        branchId,
      ),
    onSuccess: (p) =>
      onDone(
        p.status === 'partial'
          ? `Réception partielle enregistrée pour ${p.reference} : stock mis à jour, le reste est encore attendu.`
          : `${p.reference} entièrement reçu : stock mis à jour.`,
      ),
    onError: (e) => setError(getPurchaseErrorMessage(e, 'Réception impossible')),
  });

  const submit = () => {
    setError(null);
    const active = lines.filter((l) => l.qty > 0);
    if (active.length === 0) return setError('Indiquez au moins une quantité reçue');
    const bad = active.find((l) => !Number.isInteger(l.qty) || l.qty > toNum(l.item.quantity_pending));
    if (bad)
      return setError(
        `« ${bad.item.product_name} » : la quantité doit être un entier ne dépassant pas ${toNum(bad.item.quantity_pending)}`,
      );
    mutation.mutate();
  };

  const inputCls = 'w-full px-2 py-1.5 border border-slate-200 rounded-lg text-sm';

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        <div className="border-b border-slate-200 px-6 py-4 flex justify-between items-center">
          <div>
            <h3 className="text-lg font-bold">Réceptionner {purchase.reference}</h3>
            <p className="text-xs text-slate-500">{purchase.supplier_name}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg" aria-label="Fermer">
            <XCircle size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <p className="text-sm text-slate-600">
            Saisissez ce qui a réellement été livré. Mettez 0 pour un produit non livré : il restera en attente.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="py-2">Produit</th>
                  <th className="py-2 w-20 text-right">Attendu</th>
                  <th className="py-2 w-24">Reçu</th>
                  <th className="py-2 w-32">N° de lot</th>
                  <th className="py-2 w-36">Péremption</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.item.id} className="border-t border-slate-100">
                    <td className="py-2 pr-2 font-medium">{l.item.product_name}</td>
                    <td className="py-2 pr-2 text-right">{toNum(l.item.quantity_pending)}</td>
                    <td className="py-2 pr-2">
                      <input
                        type="number"
                        min={0}
                        max={toNum(l.item.quantity_pending)}
                        step={1}
                        value={l.qty}
                        onChange={(e) => patch(l.item.id, { qty: Math.floor(toNum(e.target.value)) })}
                        className={inputCls}
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input value={l.batch} onChange={(e) => patch(l.item.id, { batch: e.target.value })} className={inputCls} />
                    </td>
                    <td className="py-2">
                      <input
                        type="date"
                        value={l.expiry}
                        onChange={(e) => patch(l.item.id, { expiry: e.target.value })}
                        className={inputCls}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={updatePrice} onChange={(e) => setUpdatePrice(e.target.checked)} className="rounded" />
            Mettre à jour le prix d'achat des produits avec les prix de cette commande
          </label>
          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        </div>

        <div className="border-t border-slate-200 px-6 py-4 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 border rounded-lg">
            Annuler
          </button>
          <button
            onClick={submit}
            disabled={mutation.isPending}
            className="px-4 py-2 bg-green-600 text-white rounded-lg disabled:opacity-50"
          >
            {mutation.isPending ? 'Réception…' : 'Confirmer la réception'}
          </button>
        </div>
      </div>
    </div>
  );
}
