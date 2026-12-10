// src/lib/currency.ts
// Source unique pour les taux de change.
//
// CONVENTION (identique à l'écran Paramètres et au serveur) :
//   exchangeRate = nombre d'unités de la devise pour 1 USD
//   ex. CDF = 2300, USD = 1, EUR = 0.92.   USD vaut toujours 1.
//   Un taux à 0 signifie « non défini » : aucun taux n'est imposé par défaut.
// Conversion : montant_en_USD = montant / taux_source ; résultat = montant_en_USD × taux_cible.

export interface CurrencyDef {
  code: string;
  symbol: string;
  isActive: boolean;
  exchangeRate: number;
}

export const DEFAULT_CURRENCIES: CurrencyDef[] = [
  { code: 'CDF', symbol: 'FC', isActive: true, exchangeRate: 0 },
  { code: 'USD', symbol: '$', isActive: true, exchangeRate: 1 },
];

/** FC et CDF désignent le même franc congolais. */
export const canonCode = (code?: string | null): string => {
  const c = String(code ?? '').trim().toUpperCase();
  if (!c || c === 'FC') return 'CDF';
  return c;
};

/**
 * Normalise une liste de devises venant du serveur :
 * - USD = 1 ; si l'ancienne convention inversée est détectée (USD ≠ 1, ex. CDF=1 / USD=2500),
 *   les taux sont réexprimés « pour 1 USD ».
 */
export function normalizeCurrencies(list?: Partial<CurrencyDef>[] | null): CurrencyDef[] {
  const src = (list && list.length ? list : DEFAULT_CURRENCIES).map((c) => ({
    code: canonCode(c.code),
    symbol: c.symbol || canonCode(c.code),
    isActive: c.isActive !== false,
    exchangeRate: Number(c.exchangeRate) > 0 ? Number(c.exchangeRate) : 0,
  }));
  const usd = src.find((c) => c.code === 'USD');
  if (usd && usd.exchangeRate !== 1) {
    const u = usd.exchangeRate;
    return src.map((c) => ({ ...c, exchangeRate: c.code === 'USD' ? 1 : c.exchangeRate > 0 && u > 0 ? u / c.exchangeRate : 0 }));
  }
  if (!usd) return [...src, { code: 'USD', symbol: '$', isActive: false, exchangeRate: 1 }];
  return src;
}

export function getRate(currencies: CurrencyDef[], code?: string | null): number | undefined {
  const c = canonCode(code);
  if (c === 'USD') return 1;
  return currencies.find((x) => x.code === c)?.exchangeRate;
}

/** Combien de FC pour 1 USD (0 = taux non défini dans les paramètres). */
export const cdfPerUsd = (currencies: CurrencyDef[]): number => getRate(currencies, 'CDF') || 0;

/** Convertit un montant d'une devise à une autre. Devise inconnue : montant inchangé. */
export function convert(amount: number, from: string | null | undefined, to: string | null | undefined, currencies: CurrencyDef[]): number {
  const v = Number(amount);
  if (!Number.isFinite(v)) return 0;
  const f = canonCode(from);
  const t = canonCode(to);
  if (f === t) return v;
  const rf = getRate(currencies, f);
  const rt = getRate(currencies, t);
  if (!rf || !rt) return v;
  return (v / rf) * rt;
}

// --- Taux « courants » partagés par les utilitaires non-React (formatters, etc.) ---
let runtime: CurrencyDef[] = DEFAULT_CURRENCIES;
export const setRuntimeCurrencies = (list?: Partial<CurrencyDef>[] | null) => {
  runtime = normalizeCurrencies(list);
};
export const getRuntimeCurrencies = () => runtime;
export const convertRuntime = (amount: number, from?: string | null, to?: string | null) => convert(amount, from, to, runtime);
