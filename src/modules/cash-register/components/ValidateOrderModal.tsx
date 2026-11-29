// src/modules/cash-register/components/ValidateOrderModal.tsx
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Banknote, Smartphone, CreditCard, FileText, Landmark, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import CashModal from './CashModal';
import {
  cashRegisterService,
  getCashErrorCode,
  getCashErrorMessage,
  PAYMENT_METHOD_LABELS,
  type CashOrder,
  type CashPaymentMethod,
} from '@/services/cashRegisterService';
import { formatQueueNumber, suggestAmounts } from '../cashUtils';

interface Props {
  order: CashOrder | null;
  branchId?: string;
  currency: string;
  formatMoney: (amount: number) => string;
  onClose: () => void;
  /** Appelé après une validation réussie (rafraîchir la file). */
  onValidated: (order: CashOrder) => void;
  /** Appelé si la commande a déjà été traitée ailleurs (409). */
  onStale: () => void;
}

const METHODS: { value: CashPaymentMethod; icon: typeof Banknote }[] = [
  { value: 'cash', icon: Banknote },
  { value: 'mobile_money', icon: Smartphone },
  { value: 'card', icon: CreditCard },
  { value: 'check', icon: FileText },
  { value: 'bank_transfer', icon: Landmark },
];

const VALID_METHODS = METHODS.map((m) => m.value) as string[];

export default function ValidateOrderModal({
  order,
  branchId,
  currency,
  formatMoney,
  onClose,
  onValidated,
  onStale,
}: Props) {
  const [method, setMethod] = useState<CashPaymentMethod>('cash');
  const [received, setReceived] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<CashOrder | null>(null);

  const total = order?.total_amount ?? 0;
  const isCredit = order?.is_credit ?? false;

  // Réinitialisation à chaque nouvelle commande
  useEffect(() => {
    if (!order) return;
    const preferred = (order.payment_method || 'cash').toLowerCase();
    setMethod(VALID_METHODS.includes(preferred) ? (preferred as CashPaymentMethod) : 'cash');
    setReceived(order.is_credit ? '' : String(order.total_amount));
    setReference('');
    setNotes('');
    setError(null);
    setDone(null);
    setSubmitting(false);
  }, [order]);

  const receivedNumber = useMemo(() => {
    const n = parseFloat(received.replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  }, [received]);

  const change = Math.max(0, receivedNumber - total);
  const shortfall = Math.max(0, total - receivedNumber);
  const depositTooHigh = isCredit && receivedNumber > total;
  const cashInsufficient = !isCredit && method === 'cash' && receivedNumber < total;
  const canSubmit = !submitting && !depositTooHigh && !cashInsufficient;

  const suggestions = useMemo(() => suggestAmounts(total, currency), [total, currency]);

  if (!order) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = isCredit
        ? { amount_received: receivedNumber > 0 ? receivedNumber : undefined, notes }
        : method === 'cash'
          ? { payment_method: 'cash' as const, amount_received: receivedNumber, notes }
          : { payment_method: method, payment_reference: reference.trim(), notes };

      const result = await cashRegisterService.validateOrder(order.id, payload, branchId);
      setDone(result);
      onValidated(result);
    } catch (err) {
      const code = getCashErrorCode(err);
      setError(getCashErrorMessage(err, 'Validation impossible.'));
      if (code === 'order_already_processed' || code === 'sale_not_awaiting') onStale();
    } finally {
      setSubmitting(false);
    }
  };

  // ---------- Écran de succès : monnaie à rendre ----------
  if (done) {
    const toReturn = done.change_amount ?? 0;
    return (
      <CashModal
        open
        onClose={onClose}
        title="Vente validée"
        maxWidth="md"
        footer={
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="h-11 rounded-xl bg-blue-600 px-6 text-sm font-bold text-white transition hover:bg-blue-700"
          >
            Terminer
          </button>
        }
      >
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 size={36} />
          </div>
          <p className="text-sm text-slate-500">
            {formatQueueNumber(done.queue_number)} · {done.invoice_number || done.sale_reference}
          </p>
          <p className="text-3xl font-black text-slate-900">{formatMoney(done.total_amount)}</p>
          {isCredit ? (
            <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-700">
              Vente à crédit enregistrée
              {done.amount_received ? ` — acompte de ${formatMoney(done.amount_received)}` : ''}.
            </p>
          ) : toReturn > 0 ? (
            <div className="w-full rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                Monnaie à rendre
              </p>
              <p className="text-3xl font-black text-emerald-700">{formatMoney(toReturn)}</p>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Aucune monnaie à rendre.</p>
          )}
        </div>
      </CashModal>
    );
  }

  return (
    <CashModal
      open
      onClose={onClose}
      locked={submitting}
      title={`Encaisser ${formatQueueNumber(order.queue_number)}`}
      subtitle={`Vendeur : ${order.seller_name}${order.customer_name ? ` · Client : ${order.customer_name}` : ''}`}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            type="submit"
            form="cash-validate-form"
            disabled={!canSubmit}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white shadow-lg shadow-emerald-100 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            Valider l'encaissement
          </button>
        </>
      }
    >
      <form id="cash-validate-form" onSubmit={handleSubmit} className="space-y-5">
        {/* Total */}
        <div className="rounded-2xl bg-slate-900 p-5 text-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Total à payer · {order.items_count} article{order.items_count > 1 ? 's' : ''}
          </p>
          <p className="mt-1 text-4xl font-black tracking-tight">{formatMoney(total)}</p>
        </div>

        {isCredit ? (
          <>
            <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <p>
                Vente <strong>à crédit</strong> : le montant reste dû par le client. Vous pouvez
                enregistrer un acompte (facultatif).
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor="deposit">
                Acompte reçu (facultatif)
              </label>
              <input
                id="deposit"
                inputMode="decimal"
                value={received}
                onChange={(e) => setReceived(e.target.value)}
                placeholder="0"
                className="h-12 w-full rounded-xl border border-slate-200 px-4 text-lg font-bold outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
              {depositTooHigh && (
                <p className="mt-1.5 text-sm text-red-600">
                  L'acompte ne peut pas dépasser le total de la vente.
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Mode de paiement */}
            <div>
              <p className="mb-2 text-sm font-semibold text-slate-700">Mode de paiement</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {METHODS.map(({ value, icon: Icon }) => {
                  const active = method === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setMethod(value)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                        active
                          ? 'border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-100'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <Icon size={16} />
                      {PAYMENT_METHOD_LABELS[value]}
                    </button>
                  );
                })}
              </div>
            </div>

            {method === 'cash' ? (
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor="received">
                  Montant remis par le client
                </label>
                <input
                  id="received"
                  inputMode="decimal"
                  autoFocus
                  value={received}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setReceived(e.target.value)}
                  className="h-14 w-full rounded-xl border border-slate-200 px-4 text-2xl font-black outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {suggestions.map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => setReceived(String(amount))}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {amount === total ? 'Montant exact' : formatMoney(amount)}
                    </button>
                  ))}
                </div>
                {cashInsufficient ? (
                  <p className="mt-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700">
                    Montant insuffisant : il manque {formatMoney(shortfall)}.
                  </p>
                ) : (
                  <div className="mt-3 flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-2.5">
                    <span className="text-sm font-semibold text-emerald-700">Monnaie à rendre</span>
                    <span className="text-lg font-black text-emerald-700">{formatMoney(change)}</span>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor="reference">
                  Référence du paiement (facultatif)
                </label>
                <input
                  id="reference"
                  value={reference}
                  maxLength={100}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="N° de transaction, de chèque…"
                  className="h-12 w-full rounded-xl border border-slate-200 px-4 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
              </div>
            )}
          </>
        )}

        <div>
          <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor="notes">
            Note (facultatif)
          </label>
          <textarea
            id="notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full resize-none rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
          />
        </div>

        {error && (
          <div className="flex gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </form>
    </CashModal>
  );
}
