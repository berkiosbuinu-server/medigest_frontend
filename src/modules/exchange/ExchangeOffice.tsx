// modules/exchange/ExchangeOffice.tsx
// Bureau de change : simple convertisseur de devises.
//  - Utilise UNIQUEMENT les devises et taux définis au serveur (Paramètres > Devises).
//  - Ne crée aucun taux, n'enregistre rien (ni montant, ni opération) : tout reste en mémoire d'écran.
//  - Convention des taux : exchangeRate = unités de la devise pour 1 USD (ex. 1 USD = 2320 FC).
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, Landmark, Info, Settings } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { useCurrencyConfig } from '@/hooks/useCurrencyConfig';
import { useActivePharmacy } from '@/hooks/useActivePharmacy';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

const nf = (n: number, max = 2) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: max });

/** Accepte « 90 000 », « 90000 », « 12,5 » ou « 12.5 ». */
const parseAmount = (raw: string): number => {
  const cleaned = raw.replace(/[\s ]/g, '').replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

export default function ExchangeOffice() {
  const { user } = useAuthStore();
  // Même résolution que les autres écrans : pharmacie de l'utilisateur, sinon pharmacie active
  const { id: activePharmacyId, isLoading: isLoadingPharmacy } = useActivePharmacy();
  const pharmacyId = user?.pharmacy_id || activePharmacyId || undefined;
  const { currencies, isLoading: isLoadingConfig, error, convertAmount } = useCurrencyConfig(pharmacyId);
  const isLoading = isLoadingConfig || (!pharmacyId && isLoadingPharmacy);

  // Seules les devises actives ET dont le taux est défini au serveur (> 0) sont utilisables.
  const usable = useMemo(
    () => currencies.filter((c) => c.isActive && c.exchangeRate > 0),
    [currencies],
  );
  const missingRate = useMemo(
    () => currencies.filter((c) => c.isActive && !(c.exchangeRate > 0)),
    [currencies],
  );

  const [amount, setAmount] = useState('');
  const [fromSel, setFromSel] = useState('');
  const [toSel, setToSel] = useState('');

  // Valeurs effectives (retombent sur les devises disponibles tant que rien n'est choisi)
  const from = usable.some((c) => c.code === fromSel) ? fromSel : usable[0]?.code ?? '';
  const to = usable.some((c) => c.code === toSel) && toSel !== from
    ? toSel
    : usable.find((c) => c.code !== from)?.code ?? '';

  const symbolOf = (code: string) => usable.find((c) => c.code === code)?.symbol || code;

  const value = parseAmount(amount);
  const hasAmount = amount.trim() !== '' && !Number.isNaN(value);
  const result = hasAmount && from && to ? convertAmount(value, from, to) : null;
  const unitRate = from && to ? convertAmount(1, from, to) : null;
  const inverseRate = from && to ? convertAmount(1, to, from) : null;

  const swap = () => {
    setFromSel(to);
    setToSel(from);
    if (result !== null) setAmount(String(Math.round(result * 100) / 100));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
      </div>
    );
  }

  const isAdmin = String(user?.role).toLowerCase() === 'admin';

  return (
    <div className="max-w-3xl mx-auto p-4 md:p-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="h-11 w-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
          <Landmark size={22} />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Bureau de change</h1>
          <p className="text-sm text-slate-500">
            Conversion selon les taux définis dans les paramètres. Rien n'est enregistré.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm p-3">{error}</div>
      )}

      {usable.length < 2 ? (
        <Card className="p-6 space-y-3">
          <div className="flex items-start gap-3 text-slate-700">
            <Info size={20} className="mt-0.5 text-amber-500 shrink-0" />
            <div className="text-sm space-y-1">
              <p className="font-medium">Aucun taux de change n'est défini sur le serveur.</p>
              <p className="text-slate-500">
                Le taux par défaut est 0 : il faut au moins une devise active avec un taux supérieur à 0
                (ex. 1 USD = 2320 FC) pour pouvoir convertir.
                {missingRate.length > 0 && ` Taux manquant : ${missingRate.map((c) => c.code).join(', ')}.`}
              </p>
            </div>
          </div>
          {isAdmin && (
            <Link to="/settings">
              <Button variant="outline" size="sm" className="gap-2">
                <Settings size={16} /> Définir les taux dans les paramètres
              </Button>
            </Link>
          )}
        </Card>
      ) : (
        <>
          <Card className="p-5 md:p-6 space-y-5">
            <div>
              <label htmlFor="fx-amount" className="block text-sm font-medium text-slate-700 mb-1.5">
                Montant à convertir
              </label>
              <div className="flex gap-2">
                <input
                  id="fx-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus
                  placeholder="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="flex-1 min-w-0 h-12 rounded-lg border border-slate-200 bg-white px-4 text-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
                <select
                  aria-label="Devise de départ"
                  value={from}
                  onChange={(e) => setFromSel(e.target.value)}
                  className="h-12 w-28 rounded-lg border border-slate-200 bg-white px-3 text-base font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                >
                  {usable.map((c) => (
                    <option key={c.code} value={c.code}>{c.code} ({c.symbol})</option>
                  ))}
                </select>
              </div>
              {amount.trim() !== '' && Number.isNaN(value) && (
                <p className="text-xs text-red-600 mt-1.5">Saisissez un montant valide.</p>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-100" />
              <Button type="button" variant="outline" size="icon" onClick={swap} title="Inverser les devises" aria-label="Inverser les devises">
                <ArrowLeftRight size={18} className="rotate-90" />
              </Button>
              <div className="h-px flex-1 bg-slate-100" />
            </div>

            <div>
              <label htmlFor="fx-to" className="block text-sm font-medium text-slate-700 mb-1.5">
                Convertir en
              </label>
              <div className="flex gap-2">
                <div
                  aria-live="polite"
                  className="flex-1 min-w-0 h-12 rounded-lg bg-slate-50 border border-slate-100 px-4 flex items-center text-lg font-semibold tabular-nums text-slate-900"
                >
                  {result !== null ? nf(result) : <span className="text-slate-300 font-normal">0</span>}
                </div>
                <select
                  id="fx-to"
                  aria-label="Devise d'arrivée"
                  value={to}
                  onChange={(e) => setToSel(e.target.value)}
                  className="h-12 w-28 rounded-lg border border-slate-200 bg-white px-3 text-base font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                >
                  {usable.filter((c) => c.code !== from).map((c) => (
                    <option key={c.code} value={c.code}>{c.code} ({c.symbol})</option>
                  ))}
                </select>
              </div>
            </div>

            {result !== null && (
              <p className="text-center text-base text-slate-700">
                <span className="font-semibold tabular-nums">{nf(value)} {symbolOf(from)}</span>
                {' = '}
                <span className="font-semibold tabular-nums text-blue-600">{nf(result)} {symbolOf(to)}</span>
              </p>
            )}

            <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-3">
              <span>
                1 {from} = {unitRate !== null ? nf(unitRate, 6) : '—'} {to}
                {' · '}
                1 {to} = {inverseRate !== null ? nf(inverseRate, 6) : '—'} {from}
              </span>
              <button type="button" onClick={() => setAmount('')} className="text-blue-600 hover:underline">
                Effacer
              </button>
            </div>
          </Card>

          <Card className="p-5 md:p-6">
            <h2 className="text-sm font-semibold text-slate-800 mb-3">Taux du serveur (pour 1 USD)</h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {usable.filter((c) => c.code !== 'USD').map((c) => (
                <li key={c.code} className="flex justify-between py-2">
                  <span className="text-slate-600">1 USD</span>
                  <span className="font-medium tabular-nums">{nf(c.exchangeRate, 6)} {c.symbol}</span>
                </li>
              ))}
            </ul>
            {missingRate.length > 0 && (
              <p className="text-xs text-amber-600 mt-3">
                Taux non défini (devise exclue) : {missingRate.map((c) => c.code).join(', ')}.
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
