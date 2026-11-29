// src/modules/cash-register/cashUtils.ts
import type { CashOrderStatus } from '@/services/cashRegisterService';

// ============================================================================
// DATES — le serveur stocke des datetimes UTC « naïfs » (datetime.utcnow)
// ============================================================================

/** Interprète une date serveur (sans fuseau) comme de l'UTC. */
export const parseServerDate = (value?: string | null): Date | null => {
  if (!value) return null;
  const hasTz = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  const d = new Date(hasTz ? value : `${value}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const formatTime = (value?: string | null): string => {
  const d = parseServerDate(value);
  return d ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—';
};

export const formatDateTime = (value?: string | null): string => {
  const d = parseServerDate(value);
  return d
    ? d.toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
};

/** Minutes écoulées depuis une date serveur. */
export const minutesSince = (value: string | null | undefined, now: number): number => {
  const d = parseServerDate(value);
  return d ? Math.max(0, Math.floor((now - d.getTime()) / 60000)) : 0;
};

export const formatWaiting = (minutes: number): string => {
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

/** Valeur d'un <input type="date"> (jour local) : YYYY-MM-DD */
export const toInputDate = (d: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Borne de jour LOCAL → datetime UTC naïf attendu par le serveur.
 * Ex. à Kinshasa (UTC+1) : 2026-11-29 début → 2026-11-28T23:00:00
 */
export const toServerBound = (inputDate: string, bound: 'start' | 'end'): string => {
  const [y, m, d] = inputDate.split('-').map(Number);
  const local =
    bound === 'start' ? new Date(y, m - 1, d, 0, 0, 0, 0) : new Date(y, m - 1, d, 23, 59, 59, 999);
  return local.toISOString().slice(0, 19);
};

// ============================================================================
// STATUTS
// ============================================================================

export const STATUS_META: Record<
  CashOrderStatus,
  { label: string; className: string; dot: string }
> = {
  waiting: {
    label: 'En attente',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    dot: 'bg-amber-500',
  },
  paid: {
    label: 'Encaissée',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  cancelled: {
    label: 'Annulée',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },
};

export const formatQueueNumber = (n: number): string => `N° ${String(n).padStart(3, '0')}`;

// ============================================================================
// ESPÈCES — suggestions de montants remis par le client
// ============================================================================

const DECIMAL_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'JPY'];

export const suggestAmounts = (total: number, currency: string): number[] => {
  const steps = DECIMAL_CURRENCIES.includes(currency)
    ? [1, 5, 10, 20, 50, 100]
    : [500, 1000, 5000, 10000, 50000, 100000];
  const out = new Set<number>([total]);
  for (const step of steps) {
    const rounded = Math.ceil(total / step) * step;
    if (rounded >= total) out.add(rounded);
  }
  return Array.from(out)
    .sort((a, b) => a - b)
    .slice(0, 5);
};

// ============================================================================
// EXPORT
// ============================================================================

const csvCell = (v: unknown): string => {
  const s = String(v ?? '');
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Télécharge un CSV (séparateur « ; » + BOM pour Excel). */
export const downloadCsv = (filename: string, rows: (string | number | null | undefined)[][]) => {
  const content = '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
