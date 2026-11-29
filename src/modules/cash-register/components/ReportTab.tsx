// src/modules/cash-register/components/ReportTab.tsx
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CalendarDays,
  ChevronDown,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  Receipt,
  TrendingUp,
  Ban,
  Users,
} from 'lucide-react';
import {
  cashRegisterService,
  getCashErrorMessage,
  PAYMENT_METHOD_LABELS,
  type CashReport,
  type CashSettings,
} from '@/services/cashRegisterService';
import { downloadCsv, formatDateTime, formatTime, toInputDate, toServerBound } from '../cashUtils';

interface Props {
  settings: CashSettings;
  isAdmin: boolean;
  formatMoney: (n: number) => string;
}

const METHOD_COLORS: Record<string, string> = {
  cash: 'bg-emerald-500',
  mobile_money: 'bg-orange-500',
  card: 'bg-blue-500',
  check: 'bg-violet-500',
  bank_transfer: 'bg-cyan-500',
  credit: 'bg-slate-400',
};

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);

export default function ReportTab({ settings, isAdmin, formatMoney }: Props) {
  const today = toInputDate();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [cashierId, setCashierId] = useState('');
  const [report, setReport] = useState<CashReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const invalidRange = from > to;

  const load = useCallback(async () => {
    if (invalidRange) return;
    setLoading(true);
    setError(null);
    try {
      const data = await cashRegisterService.getReport(
        {
          start_date: toServerBound(from, 'start'),
          end_date: toServerBound(to, 'end'),
          cashier_id: isAdmin && cashierId ? cashierId : undefined,
        },
        settings.branch_id
      );
      setReport(data);
      setOpen(new Set(data.users.length === 1 ? [data.users[0].seller_id] : []));
    } catch (e) {
      setError(getCashErrorMessage(e, 'Impossible de charger le rapport.'));
    } finally {
      setLoading(false);
    }
  }, [from, to, cashierId, isAdmin, settings.branch_id, invalidRange]);

  useEffect(() => {
    load();
  }, [load]);

  const setPreset = (preset: 'today' | 'yesterday' | 'week' | 'month') => {
    const d = new Date();
    const end = new Date();
    if (preset === 'yesterday') {
      d.setDate(d.getDate() - 1);
      end.setDate(end.getDate() - 1);
    } else if (preset === 'week') {
      d.setDate(d.getDate() - 6);
    } else if (preset === 'month') {
      d.setDate(1);
    }
    setFrom(toInputDate(d));
    setTo(toInputDate(end));
  };

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const averageTicket = useMemo(
    () => (report && report.sales_count > 0 ? report.total_amount / report.sales_count : 0),
    [report]
  );

  const periodLabel = from === to ? from : `${from} → ${to}`;

  const exportCsv = () => {
    if (!report) return;
    const rows: (string | number | null | undefined)[][] = [
      ['N° file', 'Facture', 'Référence', 'Vendeur', 'Client', 'Articles', 'Montant', 'Paiement', 'Réf. paiement', 'Reçu', 'Monnaie', 'Crédit', 'Caissier', 'Créée', 'Encaissée'],
    ];
    report.users.forEach((u) =>
      u.sales.forEach((s) =>
        rows.push([
          s.queue_number,
          s.invoice_number,
          s.reference,
          u.seller_name,
          s.customer_name,
          s.items_count,
          s.amount,
          PAYMENT_METHOD_LABELS[s.payment_method ?? ''] || s.payment_method,
          s.payment_reference,
          s.amount_received,
          s.change_amount,
          s.is_credit ? 'Oui' : 'Non',
          s.cashier_name,
          formatDateTime(s.created_at),
          formatDateTime(s.validated_at),
        ])
      )
    );
    downloadCsv(`rapport-caisse_${from}_${to}.csv`, rows);
  };

  const print = () => {
    if (!report) return;
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    const sections = report.users
      .map(
        (u) => `
        <h3>${escapeHtml(u.seller_name)} — ${u.sales_count} vente(s) — ${escapeHtml(formatMoney(u.total_amount))}</h3>
        <table><thead><tr><th>N°</th><th>Facture</th><th>Client</th><th>Paiement</th><th>Heure</th><th class="r">Montant</th></tr></thead><tbody>
        ${u.sales
          .map(
            (s) => `<tr><td>${s.queue_number}</td><td>${escapeHtml(s.invoice_number || s.reference)}</td><td>${escapeHtml(
              s.customer_name || '—'
            )}</td><td>${escapeHtml(PAYMENT_METHOD_LABELS[s.payment_method ?? ''] || s.payment_method || '')}${
              s.is_credit ? ' (crédit)' : ''
            }</td><td>${escapeHtml(formatTime(s.validated_at))}</td><td class="r">${escapeHtml(formatMoney(s.amount))}</td></tr>`
          )
          .join('')}
        </tbody></table>`
      )
      .join('');
    const methods = report.by_payment_method
      .map(
        (m) =>
          `<li>${escapeHtml(PAYMENT_METHOD_LABELS[m.payment_method] || m.payment_method)} : ${escapeHtml(
            formatMoney(m.total_amount)
          )} (${m.sales_count})</li>`
      )
      .join('');
    w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Rapport de caisse</title>
      <style>
        body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a}
        h1{margin:0 0 4px;font-size:22px} h3{margin:22px 0 6px;font-size:14px}
        p.meta{margin:0 0 16px;color:#64748b;font-size:13px}
        table{width:100%;border-collapse:collapse;font-size:12px}
        th,td{border-bottom:1px solid #e2e8f0;padding:6px 8px;text-align:left}
        th{background:#f8fafc;text-transform:uppercase;font-size:10px;color:#64748b}
        .r{text-align:right} .total{font-size:18px;font-weight:800;margin:12px 0}
      </style></head><body>
      <h1>Rapport de caisse — ${escapeHtml(report.branch_name || settings.branch_name || '')}</h1>
      <p class="meta">Période : ${escapeHtml(periodLabel)}${
        report.cashier_name ? ` · Caissier : ${escapeHtml(report.cashier_name)}` : ''
      } · Édité le ${escapeHtml(formatDateTime(new Date().toISOString()))}</p>
      <p class="total">${report.sales_count} vente(s) — ${escapeHtml(formatMoney(report.total_amount))}</p>
      <ul>${methods}</ul>${sections}
      <script>window.onload=function(){window.print()}</script></body></html>`);
    w.document.close();
  };

  return (
    <div className="space-y-5">
      {/* Filtres */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Du</span>
            <div className="relative">
              <CalendarDays size={15} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
              <input
                type="date"
                value={from}
                max={to}
                onChange={(e) => e.target.value && setFrom(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Au</span>
            <div className="relative">
              <CalendarDays size={15} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
              <input
                type="date"
                value={to}
                min={from}
                max={today}
                onChange={(e) => e.target.value && setTo(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>
          </label>

          {isAdmin && (
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Caissier</span>
              <select
                value={cashierId}
                onChange={(e) => setCashierId(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              >
                <option value="">Tous les caissiers</option>
                {settings.cashiers
                  .filter((c) => c.is_active)
                  .map((c) => (
                    <option key={c.user_id} value={c.user_id}>
                      {c.user_name || c.user_email}
                    </option>
                  ))}
              </select>
            </label>
          )}

          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={load}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              title="Actualiser"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!report || report.sales_count === 0}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
            >
              <Download size={15} /> CSV
            </button>
            <button
              type="button"
              onClick={print}
              disabled={!report || report.sales_count === 0}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
            >
              <Printer size={15} /> Imprimer
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['today', "Aujourd'hui"],
              ['yesterday', 'Hier'],
              ['week', '7 derniers jours'],
              ['month', 'Ce mois'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPreset(key)}
              className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
            >
              {label}
            </button>
          ))}
        </div>
        {invalidRange && (
          <p className="text-sm text-red-600">La date de début doit précéder la date de fin.</p>
        )}
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {loading && !report ? (
        <div className="flex justify-center py-20">
          <Loader2 className="animate-spin text-blue-500" size={28} />
        </div>
      ) : report ? (
        <>
          {/* Indicateurs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi icon={<TrendingUp size={18} />} label="Total encaissé" value={formatMoney(report.total_amount)} tone="emerald" />
            <Kpi icon={<Receipt size={18} />} label="Ventes validées" value={String(report.sales_count)} tone="blue" />
            <Kpi icon={<Users size={18} />} label="Panier moyen" value={formatMoney(averageTicket)} tone="violet" />
            <Kpi icon={<Ban size={18} />} label="Annulées" value={String(report.cancelled_count)} tone="slate" />
          </div>

          {/* Répartition par mode de paiement */}
          {report.by_payment_method.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="mb-4 text-sm font-bold text-slate-800">Par mode de paiement</h3>
              <div className="space-y-3">
                {[...report.by_payment_method]
                  .sort((a, b) => b.total_amount - a.total_amount)
                  .map((m) => {
                    const pct = report.total_amount > 0 ? (m.total_amount / report.total_amount) * 100 : 0;
                    return (
                      <div key={m.payment_method}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className="font-medium text-slate-700">
                            {PAYMENT_METHOD_LABELS[m.payment_method] ||
                              (m.payment_method === 'credit' ? 'Crédit' : m.payment_method)}
                            <span className="ml-2 text-xs text-slate-400">{m.sales_count} vente(s)</span>
                          </span>
                          <span className="font-bold tabular-nums text-slate-900">
                            {formatMoney(m.total_amount)}
                            <span className="ml-2 text-xs font-medium text-slate-400">{pct.toFixed(0)}%</span>
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${METHOD_COLORS[m.payment_method] || 'bg-slate-400'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Ventes par vendeur */}
          {report.users.length === 0 ? (
            <div className="rounded-3xl border-2 border-dashed border-slate-200 py-14 text-center">
              <p className="font-bold text-slate-700">Aucune vente encaissée sur cette période</p>
              <p className="mt-1 text-sm text-slate-400">Modifiez les dates ou le caissier sélectionné.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-800">Ventes par vendeur</h3>
              {report.users.map((u) => {
                const isOpen = open.has(u.seller_id);
                return (
                  <div key={u.seller_id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() => toggle(u.seller_id)}
                      className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-slate-50"
                      aria-expanded={isOpen}
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-black text-blue-700">
                        {u.seller_name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-slate-900">{u.seller_name}</p>
                        <p className="text-xs text-slate-500">{u.sales_count} vente(s)</p>
                      </div>
                      <p className="text-lg font-black tabular-nums text-slate-900">{formatMoney(u.total_amount)}</p>
                      <ChevronDown
                        size={18}
                        className={`shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>

                    {isOpen && (
                      <div className="overflow-x-auto border-t border-slate-100">
                        <table className="w-full min-w-[640px] text-sm">
                          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                            <tr>
                              <th className="px-5 py-2.5 text-left font-semibold">N°</th>
                              <th className="px-3 py-2.5 text-left font-semibold">Facture</th>
                              <th className="px-3 py-2.5 text-left font-semibold">Client</th>
                              <th className="px-3 py-2.5 text-left font-semibold">Paiement</th>
                              <th className="px-3 py-2.5 text-left font-semibold">Caissier</th>
                              <th className="px-3 py-2.5 text-left font-semibold">Heure</th>
                              <th className="px-5 py-2.5 text-right font-semibold">Montant</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {u.sales.map((s) => (
                              <tr key={s.cash_order_id} className="hover:bg-slate-50/60">
                                <td className="px-5 py-2.5 font-bold text-slate-500">{s.queue_number}</td>
                                <td className="px-3 py-2.5 font-medium text-slate-800">
                                  {s.invoice_number || s.reference || '—'}
                                </td>
                                <td className="px-3 py-2.5 text-slate-600">{s.customer_name || '—'}</td>
                                <td className="px-3 py-2.5 text-slate-600">
                                  {PAYMENT_METHOD_LABELS[s.payment_method ?? ''] || s.payment_method || '—'}
                                  {s.is_credit && (
                                    <span className="ml-1.5 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-700">
                                      CRÉDIT
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-slate-600">{s.cashier_name || '—'}</td>
                                <td className="px-3 py-2.5 text-slate-500">{formatTime(s.validated_at)}</td>
                                <td className="px-5 py-2.5 text-right font-bold tabular-nums text-slate-900">
                                  {formatMoney(s.amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

const TONES = {
  emerald: 'bg-emerald-50 text-emerald-600',
  blue: 'bg-blue-50 text-blue-600',
  violet: 'bg-violet-50 text-violet-600',
  slate: 'bg-slate-100 text-slate-500',
};

function Kpi({
  icon,
  label,
  value,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  tone: keyof typeof TONES;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className={`mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl ${TONES[tone]}`}>{icon}</div>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-0.5 truncate text-xl font-black tabular-nums text-slate-900">{value}</p>
    </div>
  );
}
