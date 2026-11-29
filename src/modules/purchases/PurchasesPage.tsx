// src/modules/purchases/PurchasesPage.tsx
// Page « Achats » (/purchases) : historique des achats fournisseurs + création.
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Wallet,
  X,
} from 'lucide-react';
import { usePharmacyConfig } from '@/hooks/usePharmacyConfig';
import { Toaster } from '@/components/ui/Toaster';
import { formatDate } from '@/utils/date';
import {
  getPurchaseErrorMessage,
  purchaseService,
  type Purchase,
  type PurchasePaymentStatus,
  type PurchaseStatus,
} from '@/services/purchaseService';
import PurchaseFormModal from './PurchaseFormModal';
import { usePurchaseContext } from './usePurchaseContext';

const FETCH_LIMIT = 500;
const PAGE_SIZE = 15;

const STATUS_LABEL: Record<PurchaseStatus, { label: string; cls: string }> = {
  draft: { label: 'Brouillon', cls: 'bg-slate-100 text-slate-600' },
  ordered: { label: 'Commandé', cls: 'bg-blue-50 text-blue-600' },
  received: { label: 'Reçu', cls: 'bg-emerald-50 text-emerald-600' },
  partial: { label: 'Partiel', cls: 'bg-amber-50 text-amber-600' },
  completed: { label: 'Reçu', cls: 'bg-emerald-50 text-emerald-600' },
  cancelled: { label: 'Annulé', cls: 'bg-red-50 text-red-600' },
};

const PAYMENT_LABEL: Record<PurchasePaymentStatus, { label: string; cls: string }> = {
  pending: { label: 'Impayé', cls: 'bg-red-50 text-red-600' },
  partial: { label: 'Partiel', cls: 'bg-amber-50 text-amber-600' },
  paid: { label: 'Payé', cls: 'bg-emerald-50 text-emerald-600' },
};

const Pill = ({ cls, children }: { cls: string; children: ReactNode }) => (
  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${cls}`}>
    {children}
  </span>
);

export default function PurchasesPage() {
  const { pharmacyId, branchId, branchName, isLoading: contextLoading } = usePurchaseContext();
  const { formatPrice } = usePharmacyConfig(pharmacyId);

  const [statusFilter, setStatusFilter] = useState<PurchaseStatus | ''>('');
  const [paymentFilter, setPaymentFilter] = useState<PurchasePaymentStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState<Purchase | null>(null);

  const {
    data: purchases = [],
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['purchases', pharmacyId, branchId, statusFilter, paymentFilter],
    queryFn: () =>
      purchaseService.list(
        {
          limit: FETCH_LIMIT,
          status: statusFilter || undefined,
          payment_status: paymentFilter || undefined,
        },
        pharmacyId,
        branchId,
      ),
    // On attend que le contexte (branche / pharmacie) soit résolu ; sans pharmacie explicite l'API utilise la pharmacie principale
    enabled: !contextLoading,
    retry: false,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return purchases;
    return purchases.filter(
      (p) =>
        p.reference.toLowerCase().includes(q) ||
        p.supplier_name.toLowerCase().includes(q) ||
        (p.supplier_invoice ?? '').toLowerCase().includes(q),
    );
  }, [purchases, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageItems = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  const kpis = useMemo(() => {
    const active = filtered.filter((p) => p.status !== 'cancelled');
    return {
      count: active.length,
      total: active.reduce((s, p) => s + Number(p.total_amount || 0), 0),
      due: active.reduce((s, p) => s + Number(p.amount_due || 0), 0),
      unpaid: active.filter((p) => p.payment_status !== 'paid').length,
    };
  }, [filtered]);

  if (contextLoading) {
    return (
      <div className="flex h-[60vh] items-center justify-center gap-2 text-slate-400">
        <Loader2 size={20} className="animate-spin" /> Chargement de la branche…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Toaster />

      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Achats</h1>
          <p className="text-sm text-slate-400">
            Commandes et réceptions fournisseurs{branchName ? ` · Branche : ${branchName}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => refetch()}
            className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 hover:bg-slate-50"
            aria-label="Actualiser"
          >
            <RefreshCw size={18} className={isFetching ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={() => setFormOpen(true)}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-100 hover:bg-blue-700"
          >
            <Plus size={18} /> Nouvel achat
          </button>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi icon={<ShoppingBag size={20} />} tone="bg-blue-50 text-blue-600" label="Achats" value={String(kpis.count)} />
        <Kpi icon={<Receipt size={20} />} tone="bg-emerald-50 text-emerald-600" label="Total acheté" value={formatPrice(kpis.total)} />
        <Kpi icon={<Wallet size={20} />} tone="bg-amber-50 text-amber-600" label="Reste à payer" value={formatPrice(kpis.due)} />
        <Kpi icon={<AlertTriangle size={20} />} tone="bg-red-50 text-red-600" label="Factures non soldées" value={String(kpis.unpaid)} />
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            placeholder="Référence, fournisseur, n° facture…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <select
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as PurchaseStatus | '');
            setPage(0);
          }}
        >
          <option value="">Tous les statuts</option>
          <option value="draft">Brouillon</option>
          <option value="ordered">Commandé</option>
          <option value="completed">Reçu</option>
          <option value="partial">Partiel</option>
          <option value="cancelled">Annulé</option>
        </select>
        <select
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
          value={paymentFilter}
          onChange={(e) => {
            setPaymentFilter(e.target.value as PurchasePaymentStatus | '');
            setPage(0);
          }}
        >
          <option value="">Tous les paiements</option>
          <option value="pending">Impayé</option>
          <option value="partial">Partiel</option>
          <option value="paid">Payé</option>
        </select>
      </div>

      {/* Liste */}
      <div className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-20 text-slate-400">
            <Loader2 size={20} className="animate-spin" /> Chargement des achats…
          </div>
        ) : isError ? (
          <div className="py-16 text-center">
            <p className="font-bold text-red-600">Impossible de charger les achats</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{getPurchaseErrorMessage(error)}</p>
            <button
              onClick={() => refetch()}
              className="mt-4 rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-blue-600 hover:bg-blue-50"
            >
              Réessayer
            </button>
          </div>
        ) : pageItems.length === 0 ? (
          <div className="py-20 text-center">
            <ShoppingBag size={36} className="mx-auto mb-3 text-slate-200" />
            <p className="font-bold text-slate-600">
              {purchases.length === 0 ? 'Aucun achat enregistré' : 'Aucun résultat'}
            </p>
            {purchases.length === 0 && (
              <button
                onClick={() => setFormOpen(true)}
                className="mt-4 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
              >
                Enregistrer le premier achat
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Référence</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Fournisseur</th>
                  <th className="px-4 py-3 text-center">Lignes</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Reste dû</th>
                  <th className="px-4 py-3 text-left">Statut</th>
                  <th className="px-4 py-3 text-left">Paiement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {pageItems.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setSelected(p)}
                    className="cursor-pointer hover:bg-blue-50/40"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-bold text-slate-700">
                      {p.reference}
                      {p.is_credit_purchase && (
                        <span className="ml-2 rounded bg-violet-50 px-1.5 py-0.5 font-sans text-[10px] font-bold text-violet-600">
                          CRÉDIT
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(p.purchase_date)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{p.supplier_name}</td>
                    <td className="px-4 py-3 text-center text-slate-500">{p.items?.length ?? 0}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-800">{formatPrice(p.total_amount)}</td>
                    <td
                      className={`px-4 py-3 text-right font-semibold ${
                        Number(p.amount_due) > 0 ? 'text-amber-600' : 'text-slate-400'
                      }`}
                    >
                      {formatPrice(p.amount_due)}
                    </td>
                    <td className="px-4 py-3">
                      <Pill cls={STATUS_LABEL[p.status]?.cls ?? 'bg-slate-100 text-slate-600'}>
                        {STATUS_LABEL[p.status]?.label ?? p.status}
                      </Pill>
                    </td>
                    <td className="px-4 py-3">
                      <Pill cls={PAYMENT_LABEL[p.payment_status]?.cls ?? 'bg-slate-100 text-slate-600'}>
                        {PAYMENT_LABEL[p.payment_status]?.label ?? p.payment_status}
                      </Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filtered.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            <span>
              {currentPage * PAGE_SIZE + 1}–{Math.min((currentPage + 1) * PAGE_SIZE, filtered.length)} sur{' '}
              {filtered.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
                className="rounded-lg p-2 hover:bg-slate-100 disabled:opacity-30"
                aria-label="Page précédente"
              >
                <ChevronLeft size={18} />
              </button>
              <span className="px-2 font-semibold">
                {currentPage + 1} / {pageCount}
              </span>
              <button
                disabled={currentPage >= pageCount - 1}
                onClick={() => setPage(currentPage + 1)}
                className="rounded-lg p-2 hover:bg-slate-100 disabled:opacity-30"
                aria-label="Page suivante"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        )}
      </div>
      {purchases.length >= FETCH_LIMIT && (
        <p className="text-center text-xs text-slate-400">
          Les {FETCH_LIMIT} achats les plus récents sont affichés. Utilisez les filtres pour affiner.
        </p>
      )}

      <PurchaseFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        pharmacyId={pharmacyId}
        branchId={branchId}
        formatPrice={formatPrice}
      />

      {selected && (
        <PurchaseDetail purchase={selected} formatPrice={formatPrice} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function Kpi({
  icon,
  tone,
  label,
  value,
}: {
  icon: ReactNode;
  tone: string;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <div className={`mb-3 inline-flex rounded-xl p-2.5 ${tone}`}>{icon}</div>
      <div className="text-xs font-bold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-0.5 truncate text-xl font-bold text-slate-800">{value}</div>
    </div>
  );
}

function PurchaseDetail({
  purchase: p,
  formatPrice,
  onClose,
}: {
  purchase: Purchase;
  formatPrice: (n: number | string | null | undefined) => string;
  onClose: () => void;
}) {
  const st = STATUS_LABEL[p.status];
  const pay = PAYMENT_LABEL[p.payment_status];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 sm:p-8">
      <div className="w-full max-w-3xl rounded-3xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="font-mono text-lg font-bold text-slate-800">{p.reference}</h2>
            <p className="text-sm text-slate-500">
              {p.supplier_name} · {formatDate(p.purchase_date)}
              {p.supplier_invoice ? ` · Facture ${p.supplier_invoice}` : ''}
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

        <div className="space-y-5 px-6 py-5">
          <div className="flex flex-wrap gap-2">
            <Pill cls={st?.cls ?? 'bg-slate-100 text-slate-600'}>{st?.label ?? p.status}</Pill>
            <Pill cls={pay?.cls ?? 'bg-slate-100 text-slate-600'}>{pay?.label ?? p.payment_status}</Pill>
            {p.is_credit_purchase && <Pill cls="bg-violet-50 text-violet-600">Achat à crédit</Pill>}
            {p.payment_due_date && (
              <Pill cls="bg-slate-100 text-slate-600">Échéance {formatDate(p.payment_due_date)}</Pill>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Produit</th>
                  <th className="px-3 py-2 text-right">Qté</th>
                  <th className="px-3 py-2 text-right">Prix unit.</th>
                  <th className="px-3 py-2 text-left">Lot / péremption</th>
                  <th className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {p.items.map((it) => (
                  <tr key={it.id}>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-800">{it.product_name}</div>
                      <div className="text-xs text-slate-400">{it.product_code}</div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {it.quantity_ordered}
                      {it.quantity_pending > 0 && (
                        <div className="text-xs text-amber-600">{it.quantity_pending} en attente</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">{formatPrice(it.unit_price)}</td>
                    <td className="px-3 py-2 text-xs text-slate-500">
                      {it.batch_number || '—'}
                      {it.expiry_date ? ` · ${formatDate(it.expiry_date)}` : ''}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-slate-800">{formatPrice(it.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="ml-auto w-full max-w-xs space-y-1.5 text-sm">
            <Line label="Sous-total" value={formatPrice(p.subtotal)} />
            {Number(p.discount_amount) > 0 && <Line label="Remises" value={`− ${formatPrice(p.discount_amount)}`} />}
            {Number(p.tax_amount) > 0 && <Line label="TVA" value={formatPrice(p.tax_amount)} />}
            {Number(p.shipping_cost) > 0 && <Line label="Livraison" value={formatPrice(p.shipping_cost)} />}
            <div className="border-t border-slate-200 pt-1.5">
              <Line label="Total" value={formatPrice(p.total_amount)} strong />
            </div>
            <Line label="Payé" value={formatPrice(p.amount_paid)} />
            <Line label="Reste à payer" value={formatPrice(p.amount_due)} strong />
          </div>

          {p.notes && (
            <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
              <span className="mb-1 block text-xs font-bold uppercase text-slate-400">Notes</span>
              {p.notes}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-500">{label}</span>
      <span className={strong ? 'text-base font-bold text-slate-800' : 'font-semibold text-slate-700'}>
        {value}
      </span>
    </div>
  );
}
