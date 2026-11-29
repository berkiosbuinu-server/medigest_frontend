// src/modules/cash-register/components/OrderModals.tsx
import { useEffect, useState } from 'react';
import { Loader2, AlertTriangle, Wallet, XCircle } from 'lucide-react';
import CashModal from './CashModal';
import StatusBadge from './StatusBadge';
import {
  cashRegisterService,
  getCashErrorCode,
  getCashErrorMessage,
  PAYMENT_METHOD_LABELS,
  type CashOrder,
} from '@/services/cashRegisterService';
import { formatDateTime, formatQueueNumber } from '../cashUtils';

// ============================================================================
// DÉTAIL
// ============================================================================

interface DetailProps {
  orderId: string | null;
  branchId?: string;
  formatMoney: (n: number) => string;
  canCollect: boolean; // peut encaisser (caissier / admin)
  canCancel: boolean;
  onClose: () => void;
  onCollect: (order: CashOrder) => void;
  onCancel: (order: CashOrder) => void;
}

export function OrderDetailModal({
  orderId,
  branchId,
  formatMoney,
  canCollect,
  canCancel,
  onClose,
  onCollect,
  onCancel,
}: DetailProps) {
  const [order, setOrder] = useState<CashOrder | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    setOrder(null);
    setError(null);
    setLoading(true);
    cashRegisterService
      .getOrder(orderId, branchId)
      .then((o) => !cancelled && setOrder(o))
      .catch((e) => !cancelled && setError(getCashErrorMessage(e, 'Commande introuvable.')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [orderId, branchId]);

  if (!orderId) return null;

  const waiting = order?.status === 'waiting';

  return (
    <CashModal
      open
      onClose={onClose}
      maxWidth="xl"
      title={order ? `Commande ${formatQueueNumber(order.queue_number)}` : 'Commande'}
      subtitle={order ? order.invoice_number || order.sale_reference || undefined : undefined}
      footer={
        waiting && order ? (
          <>
            {canCancel && (
              <button
                type="button"
                onClick={() => onCancel(order)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-5 text-sm font-semibold text-red-600 transition hover:bg-red-50"
              >
                <XCircle size={16} /> Annuler la vente
              </button>
            )}
            {canCollect && (
              <button
                type="button"
                onClick={() => onCollect(order)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white shadow-lg shadow-emerald-100 transition hover:bg-emerald-700"
              >
                <Wallet size={16} /> Encaisser {formatMoney(order.total_amount)}
              </button>
            )}
          </>
        ) : undefined
      }
    >
      {loading && (
        <div className="flex justify-center py-12">
          <Loader2 className="animate-spin text-blue-500" />
        </div>
      )}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {order && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={order.status} />
            {order.is_credit && (
              <span className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-700">
                Vente à crédit
              </span>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <Info label="Vendeur" value={order.seller_name} />
            <Info label="Client" value={order.customer_name || '—'} />
            <Info label="Créée le" value={formatDateTime(order.created_at)} />
            {order.status === 'paid' && (
              <>
                <Info label="Encaissée le" value={formatDateTime(order.validated_at)} />
                <Info label="Caissier" value={order.cashier_name || '—'} />
                <Info
                  label="Paiement"
                  value={
                    PAYMENT_METHOD_LABELS[order.payment_method ?? ''] || order.payment_method || '—'
                  }
                />
                {order.payment_reference && <Info label="Référence" value={order.payment_reference} />}
                {order.amount_received != null && (
                  <Info label="Montant reçu" value={formatMoney(order.amount_received)} />
                )}
                {!order.is_credit && order.change_amount != null && (
                  <Info label="Monnaie rendue" value={formatMoney(order.change_amount)} />
                )}
              </>
            )}
            {order.status === 'cancelled' && (
              <>
                <Info label="Annulée le" value={formatDateTime(order.cancelled_at)} />
                <Info label="Motif" value={order.cancel_reason || '—'} />
              </>
            )}
          </dl>

          <div className="overflow-hidden rounded-2xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Produit</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Qté</th>
                  <th className="hidden px-3 py-2.5 text-right font-semibold sm:table-cell">P.U.</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(order.items ?? []).map((item, i) => (
                  <tr key={`${item.product_id}-${i}`}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-800">{item.product_name}</p>
                      {item.discount_percent > 0 && (
                        <p className="text-xs text-amber-600">Remise {item.discount_percent}%</p>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{item.quantity}</td>
                    <td className="hidden px-3 py-2.5 text-right tabular-nums text-slate-500 sm:table-cell">
                      {formatMoney(item.unit_price)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {formatMoney(item.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-900 text-white">
                  <td colSpan={2} className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide sm:hidden">
                    Total
                  </td>
                  <td colSpan={3} className="hidden px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide sm:table-cell">
                    Total
                  </td>
                  <td className="px-4 py-3 text-right text-base font-black tabular-nums">
                    {formatMoney(order.total_amount)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </CashModal>
  );
}

const Info = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
    <dd className="mt-0.5 font-medium text-slate-800">{value}</dd>
  </div>
);

// ============================================================================
// ANNULATION
// ============================================================================

interface CancelProps {
  order: CashOrder | null;
  branchId?: string;
  onClose: () => void;
  onCancelled: (order: CashOrder) => void;
  onStale: () => void;
}

const QUICK_REASONS = ['Client parti', 'Erreur du vendeur', 'Produit indisponible', 'Client a changé d\'avis'];

export function CancelOrderModal({ order, branchId, onClose, onCancelled, onStale }: CancelProps) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setError(null);
    setSubmitting(false);
  }, [order]);

  if (!order) return null;

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const result = await cashRegisterService.cancelOrder(order.id, reason.trim() || undefined, branchId);
      onCancelled(result);
    } catch (err) {
      setError(getCashErrorMessage(err, 'Annulation impossible.'));
      if (getCashErrorCode(err) === 'order_already_processed') onStale();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CashModal
      open
      onClose={onClose}
      locked={submitting}
      maxWidth="md"
      title={`Annuler ${formatQueueNumber(order.queue_number)} ?`}
      subtitle="Le stock réservé pour cette vente sera restitué."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            Retour
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={submitting}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-red-600 px-6 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-50"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            Confirmer l'annulation
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor="cancel-reason">
            Motif (facultatif)
          </label>
          <textarea
            id="cancel-reason"
            rows={3}
            maxLength={500}
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full resize-none rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-red-400 focus:ring-4 focus:ring-red-50"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        {error && (
          <div className="flex gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </CashModal>
  );
}
