// src/modules/cash-register/components/QueueTab.tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Search,
  RefreshCw,
  Loader2,
  Clock,
  User,
  ShoppingBasket,
  Wallet,
  XCircle,
  Eye,
  Inbox,
  CalendarDays,
} from 'lucide-react';
import {
  cashRegisterService,
  getCashErrorMessage,
  PAYMENT_METHOD_LABELS,
  type CashOrder,
  type CashOrderStatus,
  type CashSettings,
} from '@/services/cashRegisterService';
import StatusBadge from './StatusBadge';
import ValidateOrderModal from './ValidateOrderModal';
import { OrderDetailModal, CancelOrderModal } from './OrderModals';
import {
  formatQueueNumber,
  formatTime,
  formatWaiting,
  minutesSince,
  toInputDate,
  toServerBound,
} from '../cashUtils';

export interface NotifyFn {
  (t: { title: string; description?: string; variant?: 'success' | 'destructive' | 'warning' | 'info' }): void;
}

interface Props {
  settings: CashSettings;
  /** Caissier ou admin : peut encaisser et voir toute la branche. */
  canOperate: boolean;
  currentUserId?: string;
  currency: string;
  formatMoney: (n: number) => string;
  notify: NotifyFn;
  /** Rafraîchit les réglages (compteur d'attente) après une action. */
  onOrdersChanged: () => void;
  /** Remonte le nombre de ventes en attente (badge de l'onglet). */
  onWaitingCountChange?: (count: number) => void;
}

const POLL_MS = 10_000;

const FILTERS: { value: CashOrderStatus; label: string }[] = [
  { value: 'waiting', label: 'En attente' },
  { value: 'paid', label: 'Encaissées' },
  { value: 'cancelled', label: 'Annulées' },
];

export default function QueueTab({
  settings,
  canOperate,
  currentUserId,
  currency,
  formatMoney,
  notify,
  onOrdersChanged,
  onWaitingCountChange,
}: Props) {
  const branchId = settings.branch_id;

  const [statusFilter, setStatusFilter] = useState<CashOrderStatus>('waiting');
  const [day, setDay] = useState(toInputDate());
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [orders, setOrders] = useState<CashOrder[]>([]);
  const [waitingCount, setWaitingCount] = useState(0);
  const [waitingAmount, setWaitingAmount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const [detailId, setDetailId] = useState<string | null>(null);
  const [toCollect, setToCollect] = useState<CashOrder | null>(null);
  const [toCancel, setToCancel] = useState<CashOrder | null>(null);

  const requestSeq = useRef(0);
  const knownWaiting = useRef<Set<string> | null>(null);

  // Recherche avec délai
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Horloge pour les durées d'attente
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const load = useCallback(
    async (mode: 'initial' | 'silent' | 'manual' = 'initial') => {
      const seq = ++requestSeq.current;
      if (mode === 'initial') setLoading(true);
      if (mode === 'manual') setRefreshing(true);
      try {
        const res = await cashRegisterService.listOrders(
          {
            status: statusFilter,
            search: search || undefined,
            limit: 200,
            ...(statusFilter !== 'waiting'
              ? { start_date: toServerBound(day, 'start'), end_date: toServerBound(day, 'end') }
              : {}),
          },
          branchId
        );
        if (seq !== requestSeq.current) return; // réponse périmée

        setOrders(res.items);
        setWaitingCount(res.waiting_count);
        setWaitingAmount(res.waiting_amount);
        setError(null);
        onWaitingCountChange?.(res.waiting_count);

        // Notification des nouvelles ventes en attente (caissier/admin uniquement)
        if (statusFilter === 'waiting' && !search) {
          const ids = new Set(res.items.map((o) => o.id));
          if (knownWaiting.current && canOperate) {
            const fresh = res.items.filter((o) => !knownWaiting.current!.has(o.id));
            if (fresh.length > 0) {
              const o = fresh[0];
              notify({
                title:
                  fresh.length === 1
                    ? `Nouvelle vente ${formatQueueNumber(o.queue_number)}`
                    : `${fresh.length} nouvelles ventes en attente`,
                description:
                  fresh.length === 1 ? `${o.seller_name} · ${formatMoney(o.total_amount)}` : undefined,
                variant: 'info',
              });
            }
          }
          knownWaiting.current = ids;
        }
      } catch (e) {
        if (seq === requestSeq.current) setError(getCashErrorMessage(e, 'Chargement impossible.'));
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [statusFilter, search, day, branchId, canOperate]
  );

  // Chargement quand les filtres changent
  useEffect(() => {
    if (statusFilter !== 'waiting') knownWaiting.current = null;
    load('initial');
  }, [load, statusFilter]);

  // Rafraîchissement automatique
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) load('silent');
    };
    const t = setInterval(tick, POLL_MS);
    const onVisible = () => !document.hidden && load('silent');
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const afterChange = useCallback(() => {
    load('silent');
    onOrdersChanged();
  }, [load, onOrdersChanged]);

  const canCancelOrder = (o: CashOrder) =>
    o.status === 'waiting' && (canOperate || o.seller_id === currentUserId);

  const handleValidated = (o: CashOrder) => {
    // La modale affiche son écran de succès ; on rafraîchit en arrière-plan.
    knownWaiting.current?.delete(o.id);
    afterChange();
  };

  const handleCancelled = (o: CashOrder) => {
    setToCancel(null);
    setDetailId(null);
    notify({
      title: `Vente ${formatQueueNumber(o.queue_number)} annulée`,
      description: 'Le stock a été restitué.',
      variant: 'success',
    });
    afterChange();
  };

  // ---------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      {/* Bandeau résumé */}
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">En attente</p>
          <p className="mt-1 text-3xl font-black text-amber-800">{waitingCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">À encaisser</p>
          <p className="mt-1 truncate text-xl font-black text-slate-900">{formatMoney(waitingAmount)}</p>
        </div>
      </div>

      {/* Filtres */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex rounded-2xl bg-slate-100 p-1">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setStatusFilter(f.value)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                statusFilter === f.value
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {f.label}
              {f.value === 'waiting' && waitingCount > 0 && (
                <span className="ml-2 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {waitingCount}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-1 flex-col gap-2 sm:flex-row lg:max-w-xl lg:justify-end">
          {statusFilter !== 'waiting' && (
            <label className="relative">
              <CalendarDays size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
              <input
                type="date"
                value={day}
                max={toInputDate()}
                onChange={(e) => e.target.value && setDay(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100 sm:w-44"
              />
            </label>
          )}
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="N° facture, client, vendeur…"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>
          <button
            type="button"
            onClick={() => load('manual')}
            disabled={refreshing}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
            title="Actualiser"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
            <span className="sm:hidden lg:inline">Actualiser</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {/* Liste */}
      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="animate-spin text-blue-500" size={28} />
        </div>
      ) : orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-slate-200 py-16 text-center">
          <Inbox size={36} className="text-slate-300" />
          <p className="font-bold text-slate-700">
            {statusFilter === 'waiting' ? 'Aucune vente en attente' : 'Aucune commande'}
          </p>
          <p className="max-w-xs text-sm text-slate-400">
            {statusFilter === 'waiting'
              ? 'Les ventes créées par les vendeurs apparaîtront ici automatiquement.'
              : 'Aucun résultat pour ce jour et cette recherche.'}
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {orders.map((o) => {
            const waitMin = minutesSince(o.created_at, now);
            const urgent = o.status === 'waiting' && waitMin >= 10;
            return (
              <li
                key={o.id}
                className={`group flex flex-col gap-4 rounded-2xl border bg-white p-4 shadow-sm transition hover:shadow-md sm:flex-row sm:items-center ${
                  urgent ? 'border-amber-300' : 'border-slate-200'
                }`}
              >
                {/* Ticket */}
                <div
                  className={`flex h-16 w-full shrink-0 items-center justify-center rounded-xl text-xl font-black sm:h-20 sm:w-20 ${
                    o.status === 'waiting'
                      ? 'bg-amber-100 text-amber-800'
                      : o.status === 'paid'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {formatQueueNumber(o.queue_number)}
                </div>

                {/* Infos */}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={o.status} />
                    {o.is_credit && (
                      <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">
                        Crédit
                      </span>
                    )}
                    {o.status === 'paid' && o.payment_method && (
                      <span className="text-xs font-medium text-slate-500">
                        {PAYMENT_METHOD_LABELS[o.payment_method] || o.payment_method}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-sm font-semibold text-slate-800">
                    {o.invoice_number || o.sale_reference || 'Vente'}
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <User size={12} /> {o.seller_name}
                      {o.customer_name ? ` → ${o.customer_name}` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ShoppingBasket size={12} /> {o.items_count} article{o.items_count > 1 ? 's' : ''}
                    </span>
                    <span className={`inline-flex items-center gap-1 ${urgent ? 'font-bold text-amber-600' : ''}`}>
                      <Clock size={12} />
                      {o.status === 'waiting'
                        ? `Attend depuis ${formatWaiting(waitMin)}`
                        : formatTime(o.validated_at || o.cancelled_at || o.created_at)}
                    </span>
                  </div>
                </div>

                {/* Montant + actions */}
                <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                  <p className="text-xl font-black tabular-nums text-slate-900">{formatMoney(o.total_amount)}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailId(o.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
                      title="Voir le détail"
                      aria-label="Voir le détail"
                    >
                      <Eye size={16} />
                    </button>
                    {canCancelOrder(o) && (
                      <button
                        type="button"
                        onClick={() => setToCancel(o)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-red-100 text-red-500 transition hover:bg-red-50"
                        title="Annuler"
                        aria-label="Annuler la vente"
                      >
                        <XCircle size={16} />
                      </button>
                    )}
                    {canOperate && o.status === 'waiting' && (
                      <button
                        type="button"
                        onClick={() => setToCollect(o)}
                        className="inline-flex h-9 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-md shadow-emerald-100 transition hover:bg-emerald-700"
                      >
                        <Wallet size={15} /> Encaisser
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Modales */}
      <OrderDetailModal
        orderId={detailId}
        branchId={branchId}
        formatMoney={formatMoney}
        canCollect={canOperate}
        canCancel={!!detailId && orders.some((o) => o.id === detailId && canCancelOrder(o))}
        onClose={() => setDetailId(null)}
        onCollect={(o) => {
          setDetailId(null);
          setToCollect(o);
        }}
        onCancel={(o) => {
          setDetailId(null);
          setToCancel(o);
        }}
      />

      <ValidateOrderModal
        order={toCollect}
        branchId={branchId}
        currency={currency}
        formatMoney={formatMoney}
        onClose={() => setToCollect(null)}
        onValidated={handleValidated}
        onStale={afterChange}
      />

      <CancelOrderModal
        order={toCancel}
        branchId={branchId}
        onClose={() => setToCancel(null)}
        onCancelled={handleCancelled}
        onStale={afterChange}
      />
    </div>
  );
}
