// VentesDetaillees.tsx
// Onglet « Ventes détaillées » de la page Historique :
// suivi des ventes quasi temps réel, produit par produit, avec la quantité
// vendue par chaque utilisateur (date, heure, quantité, montant) et les totaux.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  TrendingUp,
  Users,
  Activity,
} from 'lucide-react';
import api from '@/api/client';
import { getInventory, type ProductStock } from '@/services/stockService';
import { formatMoney } from '@/modules/formatters';

// ============================================================================
// TYPES
// ============================================================================

type PeriodMode = 'day' | 'week' | 'month' | 'year';

type Amounts = Record<string, number>; // montant par devise

interface StockAtPeriod {
  opening?: number;
  closing?: number;
}

interface SoldLine {
  key: string;
  saleId: string;
  reference: string;
  userId: string;
  userName: string;
  timestamp: number;
  quantity: number;
  amount: number;
  currency: string;
}

interface UserAgg {
  userId: string;
  userName: string;
  quantity: number;
  amounts: Amounts;
}

interface ProductAgg {
  productId: string;
  name: string;
  code: string;
  openingStock: number | null; // stock AVANT les ventes de la période
  closingStock: number | null; // reste à la fin de la période
  soldQuantity: number;
  amounts: Amounts;
  users: UserAgg[];
  lines: SoldLine[];
}

// ============================================================================
// CONSTANTES / HELPERS
// ============================================================================

const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];
// Lundi → Dimanche
const WEEK_DAYS_FR = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

const USER_COLORS = [
  '#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626',
  '#0891b2', '#db2777', '#65a30d', '#ea580c', '#4f46e5',
];

const AUTO_REFRESH_MS = 30_000;
const PAGE_SIZE = 1000;
const MAX_PAGES = 40;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

/** Lundi de la semaine de la date donnée */
const mondayOf = (d: Date): Date => {
  const base = startOfDay(d);
  const offset = base.getDay() === 0 ? 6 : base.getDay() - 1;
  base.setDate(base.getDate() - offset);
  return base;
};

const addDays = (d: Date, n: number): Date => {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
};

/** Même convention que le reste de l'app : heure locale → UTC naïf (sans « Z ») */
const toServerDate = (d: Date): string => d.toISOString().slice(0, 19);

const fmtDate = (ts: number) =>
  new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

const fmtTime = (ts: number) =>
  new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const fmtShort = (d: Date) =>
  d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });

const fmtNumber = (n: number) => new Intl.NumberFormat('fr-FR').format(n);

const addAmount = (target: Amounts, currency: string, value: number) => {
  target[currency] = (target[currency] || 0) + value;
};

const formatAmounts = (amounts: Amounts): string => {
  const entries = Object.entries(amounts).filter(([, v]) => v !== 0);
  if (entries.length === 0) return formatMoney(0, 'FC');
  return entries.map(([cur, v]) => formatMoney(v, cur)).join(' + ');
};

const userColor = (index: number) => USER_COLORS[index % USER_COLORS.length];

// ============================================================================
// COMPOSANT
// ============================================================================

export default function VentesDetaillees() {
  const today = useMemo(() => new Date(), []);

  const [mode, setMode] = useState<PeriodMode>('day');
  const [anchorWeek, setAnchorWeek] = useState<Date>(() => mondayOf(new Date())); // lundi de la semaine affichée
  const [selectedDay, setSelectedDay] = useState<Date>(() => startOfDay(new Date()));
  const [selectedMonth, setSelectedMonth] = useState<number>(today.getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(today.getFullYear());

  const [rawSales, setRawSales] = useState<any[]>([]);
  const [stock, setStock] = useState<Map<string, ProductStock>>(new Map());
  // Stock reconstitué depuis les mouvements (null = service indisponible → estimation)
  const [stockAtPeriod, setStockAtPeriod] = useState<Map<string, StockAtPeriod> | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [search, setSearch] = useState('');
  const [showUnsold, setShowUnsold] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // ------------------------------------------------------------------
  // Période sélectionnée
  // ------------------------------------------------------------------
  const range = useMemo((): { start: Date; end: Date; label: string } => {
    switch (mode) {
      case 'day': {
        const start = startOfDay(selectedDay);
        return {
          start,
          end: endOfDay(selectedDay),
          label: `${WEEK_DAYS_FR[(selectedDay.getDay() + 6) % 7]} ${fmtDate(selectedDay.getTime())}`,
        };
      }
      case 'week': {
        const start = anchorWeek;
        const endDay = addDays(anchorWeek, 6);
        return {
          start,
          end: endOfDay(endDay),
          label: `Semaine du ${fmtDate(start.getTime())} au ${fmtDate(endDay.getTime())}`,
        };
      }
      case 'month': {
        const start = new Date(selectedYear, selectedMonth, 1, 0, 0, 0, 0);
        const end = new Date(selectedYear, selectedMonth + 1, 0, 23, 59, 59, 999);
        return { start, end, label: `${MONTHS_FR[selectedMonth]} ${selectedYear}` };
      }
      case 'year':
      default: {
        return {
          start: new Date(selectedYear, 0, 1, 0, 0, 0, 0),
          end: new Date(selectedYear, 11, 31, 23, 59, 59, 999),
          label: `Année ${selectedYear}`,
        };
      }
    }
  }, [mode, anchorWeek, selectedDay, selectedMonth, selectedYear]);

  // ------------------------------------------------------------------
  // Chargement des données (ventes paginées + stock actuel)
  // ------------------------------------------------------------------
  const requestId = useRef(0);

  const loadData = useCallback(
    async (silent = false) => {
      const myRequest = ++requestId.current;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const all: any[] = [];
        for (let page = 0; page < MAX_PAGES; page++) {
          const response = await api.get('/sales/', {
            params: {
              start_date: toServerDate(range.start),
              end_date: toServerDate(range.end),
              status: 'completed',
              limit: PAGE_SIZE,
              skip: page * PAGE_SIZE,
              sort_by: 'created_at',
              sort_order: 'desc',
            },
          });
          const items: any[] = response.data?.items || response.data?.data || [];
          all.push(...items);
          if (!response.data?.has_more || items.length === 0) break;
        }

        let inventory: ProductStock[] = [];
        try {
          inventory = await getInventory();
        } catch (stockError) {
          console.error('Erreur chargement stock (ventes détaillées):', stockError);
        }

        // Stock avant ventes / à la fin de la période (depuis les mouvements de stock)
        let periodStock: Map<string, StockAtPeriod> | null = null;
        try {
          const res = await api.get('/sales/stock-at-period', {
            params: { start_date: toServerDate(range.start), end_date: toServerDate(range.end) },
          });
          periodStock = new Map(
            (res.data?.items || []).map((row: any) => [
              String(row.product_id),
              {
                opening: row.opening_stock === undefined ? undefined : Number(row.opening_stock),
                closing: row.closing_stock === undefined ? undefined : Number(row.closing_stock),
              },
            ])
          );
        } catch (periodError) {
          console.error('Erreur chargement stock de la période:', periodError);
        }

        // Ignorer une réponse obsolète (changement de période pendant le chargement)
        if (myRequest !== requestId.current) return;

        setRawSales(all);
        setStock(new Map(inventory.map((p) => [p.id, p])));
        setStockAtPeriod(periodStock);
        setLastUpdate(new Date());
      } catch (e: any) {
        if (myRequest !== requestId.current) return;
        console.error('Erreur chargement ventes détaillées:', e);
        setError(e?.response?.data?.detail || 'Impossible de charger les ventes détaillées');
      } finally {
        if (myRequest === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [range.start, range.end]
  );

  // Rechargement à chaque changement de période
  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Suivi quasi temps réel : rafraîchissement automatique
  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadData(true);
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [autoRefresh, loadData]);

  // ------------------------------------------------------------------
  // Agrégation par produit / utilisateur
  // ------------------------------------------------------------------
  const { products, userTotals, grandQuantity, grandAmounts, lineCount } = useMemo(() => {
    const productMap = new Map<string, ProductAgg>();

    // Stock avant ventes et reste : mouvements de stock si disponibles,
    // sinon stock actuel (produit sans mouvement) ; estimation en dernier recours.
    const resolveStock = (productId: string): { opening: number | null; closing: number | null } => {
      const current = stock.has(productId) ? Number(stock.get(productId)!.quantity) || 0 : null;
      if (stockAtPeriod) {
        const row = stockAtPeriod.get(productId);
        const opening = row?.opening ?? current;
        const closing = row?.closing ?? opening;
        return { opening, closing };
      }
      return { opening: null, closing: current }; // opening estimé plus bas
    };

    for (const sale of rawSales) {
      if (sale.status && sale.status !== 'completed') continue; // retours/annulations exclus
      const ts = new Date(sale.created_at).getTime();
      if (Number.isNaN(ts)) continue;
      const userId = String(sale.created_by || sale.seller_name || 'inconnu');
      const userName = sale.seller_name || 'Inconnu';
      const saleCurrency = sale.currency || 'FC';

      for (const item of sale.items || []) {
        const productId = String(item.product_id || item.product_code || item.product_name);
        const quantity = Number(item.quantity) || 0;
        if (quantity <= 0) continue;
        const amount =
          Number(item.total) || Number(item.subtotal) || (Number(item.unit_price) || 0) * quantity;
        const currency = item.currency || saleCurrency;

        let agg = productMap.get(productId);
        if (!agg) {
          const st = stock.get(productId);
          const { opening, closing } = resolveStock(productId);
          agg = {
            productId,
            name: item.product_name || st?.name || `Produit ${productId.slice(-6)}`,
            code: item.product_code || st?.code || '',
            openingStock: opening,
            closingStock: closing,
            soldQuantity: 0,
            amounts: {},
            users: [],
            lines: [],
          };
          productMap.set(productId, agg);
        }

        agg.soldQuantity += quantity;
        addAmount(agg.amounts, currency, amount);

        let userAgg = agg.users.find((u) => u.userId === userId);
        if (!userAgg) {
          userAgg = { userId, userName, quantity: 0, amounts: {} };
          agg.users.push(userAgg);
        }
        userAgg.quantity += quantity;
        addAmount(userAgg.amounts, currency, amount);

        agg.lines.push({
          key: `${sale.id}-${item.id || agg.lines.length}`,
          saleId: sale.id,
          reference: sale.receipt_number || sale.invoice_number || sale.reference || '',
          userId,
          userName,
          timestamp: ts,
          quantity,
          amount,
          currency,
        });
      }
    }

    // Produits du stock sans vente sur la période (optionnel)
    if (showUnsold) {
      stock.forEach((st, id) => {
        if (!productMap.has(id)) {
          productMap.set(id, {
            productId: id,
            name: st.name,
            code: st.code,
            openingStock: resolveStock(id).opening,
            closingStock: resolveStock(id).closing,
            soldQuantity: 0,
            amounts: {},
            users: [],
            lines: [],
          });
        }
      });
    }

    const list = Array.from(productMap.values());
    list.forEach((p) => {
      // Repli : service de stock indisponible → stock initial estimé (reste + vendu)
      if (p.openingStock === null && p.closingStock !== null) {
        p.openingStock = p.closingStock + p.soldQuantity;
      }
      p.users.sort((a, b) => b.quantity - a.quantity);
      p.lines.sort((a, b) => b.timestamp - a.timestamp);
    });
    list.sort((a, b) => b.soldQuantity - a.soldQuantity || a.name.localeCompare(b.name));

    // Totaux généraux
    const userMap = new Map<string, UserAgg>();
    const grandAmts: Amounts = {};
    let qty = 0;
    let lines = 0;
    list.forEach((p) => {
      qty += p.soldQuantity;
      lines += p.lines.length;
      Object.entries(p.amounts).forEach(([cur, v]) => addAmount(grandAmts, cur, v));
      p.users.forEach((u) => {
        let g = userMap.get(u.userId);
        if (!g) {
          g = { userId: u.userId, userName: u.userName, quantity: 0, amounts: {} };
          userMap.set(u.userId, g);
        }
        g.quantity += u.quantity;
        Object.entries(u.amounts).forEach(([cur, v]) => addAmount(g!.amounts, cur, v));
      });
    });

    return {
      products: list,
      userTotals: Array.from(userMap.values()).sort((a, b) => b.quantity - a.quantity),
      grandQuantity: qty,
      grandAmounts: grandAmts,
      lineCount: lines,
    };
  }, [rawSales, stock, stockAtPeriod, showUnsold]);

  // Couleur stable par utilisateur
  const colorByUser = useMemo(() => {
    const map = new Map<string, string>();
    userTotals.forEach((u, i) => map.set(u.userId, userColor(i)));
    return map;
  }, [userTotals]);

  const visibleProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        p.code.toLowerCase().includes(term) ||
        p.users.some((u) => u.userName.toLowerCase().includes(term))
    );
  }, [products, search]);

  const toggleExpanded = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allExpanded = visibleProducts.length > 0 && visibleProducts.every((p) => expanded.has(p.productId));
  const toggleAll = () =>
    setExpanded(allExpanded ? new Set() : new Set(visibleProducts.map((p) => p.productId)));

  // ------------------------------------------------------------------
  // Navigation période
  // ------------------------------------------------------------------
  const weekDays = useMemo(
    () => WEEK_DAYS_FR.map((label, i) => ({ label, date: addDays(anchorWeek, i) })),
    [anchorWeek]
  );

  const shiftWeek = (delta: number) => {
    const next = addDays(anchorWeek, delta * 7);
    setAnchorWeek(next);
    // En mode jour, on garde le même jour de la semaine dans la nouvelle semaine
    if (mode === 'day') {
      const dow = (selectedDay.getDay() + 6) % 7;
      setSelectedDay(addDays(next, dow));
    }
  };

  const pickMode = (m: PeriodMode) => {
    setMode(m);
    if (m === 'day') {
      // revenir sur un jour cohérent avec la semaine affichée
      const inWeek = selectedDay >= anchorWeek && selectedDay <= endOfDay(addDays(anchorWeek, 6));
      if (!inWeek) setSelectedDay(anchorWeek);
    }
  };

  const modeBtn = (m: PeriodMode, label: string) => (
    <button
      key={m}
      onClick={() => pickMode(m)}
      className={`rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
        mode === m ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
      }`}
    >
      {label}
    </button>
  );

  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, i) => current - i);
  }, []);

  // ------------------------------------------------------------------
  // RENDU
  // ------------------------------------------------------------------
  return (
    <section className="space-y-4">
      {/* En-tête */}
      <div className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm md:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-800">
              <Activity size={20} className="text-blue-600" /> Ventes détaillées — suivi en temps réel
            </h2>
            <p className="text-xs text-slate-400">
              Quantité vendue par chaque utilisateur, produit par produit · {range.label}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-500">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Actualisation auto (30 s)
            </label>
            {autoRefresh && (
              <span className="flex items-center gap-1 text-xs font-bold text-emerald-600">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                En direct
              </span>
            )}
            {lastUpdate && (
              <span className="text-xs text-slate-400">Mis à jour à {fmtTime(lastUpdate.getTime())}</span>
            )}
            <button
              onClick={() => loadData(true)}
              disabled={loading || refreshing}
              className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={16} className={refreshing || loading ? 'animate-spin' : ''} /> Actualiser
            </button>
          </div>
        </div>

        {/* Filtre de période */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {modeBtn('day', 'Jour')}
          {modeBtn('week', 'Semaine')}
          {modeBtn('month', 'Mois')}
          {modeBtn('year', 'Année')}
          {(mode === 'month' || mode === 'year') && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="ml-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
        </div>

        {(mode === 'day' || mode === 'week') && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              onClick={() => shiftWeek(-1)}
              className="rounded-lg border border-slate-200 p-2 hover:bg-slate-50"
              title="Semaine précédente"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="px-2 text-sm font-bold text-slate-700">
              Semaine du {fmtShort(anchorWeek)} au {fmtShort(addDays(anchorWeek, 6))} {addDays(anchorWeek, 6).getFullYear()}
            </span>
            <button
              onClick={() => shiftWeek(1)}
              className="rounded-lg border border-slate-200 p-2 hover:bg-slate-50"
              title="Semaine suivante"
            >
              <ChevronRight size={16} />
            </button>
            <button
              onClick={() => {
                const monday = mondayOf(new Date());
                setAnchorWeek(monday);
                setSelectedDay(startOfDay(new Date()));
              }}
              className="ml-1 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200"
            >
              Cette semaine
            </button>
          </div>
        )}

        {mode === 'day' && (
          <div className="mt-3 flex flex-wrap gap-2">
            {weekDays.map(({ label, date }) => {
              const active = startOfDay(selectedDay).getTime() === date.getTime();
              return (
                <button
                  key={label}
                  onClick={() => setSelectedDay(date)}
                  className={`rounded-xl border px-3 py-2 text-center text-sm font-semibold transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="block">{label}</span>
                  <span className="block text-[11px] font-normal text-slate-400">{fmtShort(date)}</span>
                </button>
              );
            })}
          </div>
        )}

        {mode === 'month' && (
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {MONTHS_FR.map((label, i) => (
              <button
                key={label}
                onClick={() => setSelectedMonth(i)}
                className={`rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                  selectedMonth === i
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Totaux généraux */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-100">
              <ShoppingBag size={20} className="text-blue-600" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Produits vendus</p>
              <p className="text-xl font-black text-slate-800">
                {products.filter((p) => p.soldQuantity > 0).length}
              </p>
            </div>
          </div>
        </div>
        <div className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100">
              <Package size={20} className="text-emerald-600" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Quantité totale vendue</p>
              <p className="text-xl font-black text-slate-800">{fmtNumber(grandQuantity)}</p>
            </div>
          </div>
        </div>
        <div className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-100">
              <Users size={20} className="text-violet-600" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Utilisateurs vendeurs</p>
              <p className="text-xl font-black text-slate-800">{userTotals.length}</p>
            </div>
          </div>
        </div>
        <div className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100">
              <TrendingUp size={20} className="text-amber-600" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-400">Montant total</p>
              <p className="truncate text-lg font-black text-slate-800">{formatAmounts(grandAmounts)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Total par utilisateur */}
      {userTotals.length > 0 && (
        <div className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm md:p-5">
          <h3 className="mb-3 text-sm font-black text-slate-800">Total par utilisateur (tous produits)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="p-2">Utilisateur</th>
                  <th className="p-2 text-right">Qté vendue</th>
                  <th className="p-2 text-right">Montant</th>
                </tr>
              </thead>
              <tbody>
                {userTotals.map((u) => (
                  <tr key={u.userId} className="border-t border-slate-100">
                    <td className="p-2 font-semibold text-slate-700">
                      <span
                        className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: colorByUser.get(u.userId) }}
                      />
                      {u.userName}
                    </td>
                    <td className="p-2 text-right font-bold">{fmtNumber(u.quantity)}</td>
                    <td className="p-2 text-right font-bold text-blue-600">{formatAmounts(u.amounts)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50">
                  <td className="p-2 font-black text-slate-800">TOTAL</td>
                  <td className="p-2 text-right font-black">{fmtNumber(grandQuantity)}</td>
                  <td className="p-2 text-right font-black text-blue-700">{formatAmounts(grandAmounts)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Liste produits */}
      <div className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between md:p-5">
          <h3 className="text-lg font-black text-slate-800">
            Produits ({visibleProducts.length}) · {lineCount} ligne{lineCount > 1 ? 's' : ''} de vente
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Produit, code ou utilisateur..."
                className="w-64 rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-500">
              <input
                type="checkbox"
                checked={showUnsold}
                onChange={(e) => setShowUnsold(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Inclure les produits non vendus
            </label>
            <button
              onClick={toggleAll}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              {allExpanded ? 'Tout replier' : 'Tout déplier'}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-10 text-slate-400">
            <Loader2 className="mr-2 animate-spin" size={20} /> Chargement...
          </div>
        ) : error ? (
          <div className="p-10 text-center">
            <p className="mb-3 text-red-500">{error}</p>
            <button
              onClick={() => loadData(false)}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white"
            >
              Réessayer
            </button>
          </div>
        ) : visibleProducts.length === 0 ? (
          <div className="p-10 text-center text-slate-400">Aucune vente sur cette période</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleProducts.map((product) => {
              const isOpen = expanded.has(product.productId);
              const remaining = product.closingStock;
              const initial = product.openingStock;
              const barBase = initial && initial > 0 ? initial : product.soldQuantity || 1;

              return (
                <div key={product.productId}>
                  <button
                    onClick={() => toggleExpanded(product.productId)}
                    className="w-full p-4 text-left transition-colors hover:bg-slate-50 md:p-5"
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-base font-black text-slate-800">{product.name}</p>
                        <p className="text-xs text-slate-400">{product.code || '—'}</p>

                        {/* Barre : parts vendues par utilisateur + reste */}
                        <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                          {product.users.map((u) => (
                            <div
                              key={u.userId}
                              title={`${u.userName} : ${u.quantity}`}
                              style={{
                                width: `${(u.quantity / barBase) * 100}%`,
                                backgroundColor: colorByUser.get(u.userId),
                              }}
                            />
                          ))}
                        </div>

                        {/* Résumé « user1 a vendu 15 · user2 a vendu 20 » */}
                        <p className="mt-2 text-xs text-slate-500">
                          {product.users.length === 0
                            ? 'Aucune vente sur la période'
                            : product.users.map((u, i) => (
                                <span key={u.userId}>
                                  {i > 0 && ' · '}
                                  <span
                                    className="mr-1 inline-block h-2 w-2 rounded-full"
                                    style={{ backgroundColor: colorByUser.get(u.userId) }}
                                  />
                                  <span className="font-semibold text-slate-700">{u.userName}</span> a vendu{' '}
                                  <span className="font-bold text-slate-800">{fmtNumber(u.quantity)}</span>
                                </span>
                              ))}
                        </p>
                      </div>

                      <div className="grid shrink-0 grid-cols-4 gap-4 text-center">
                        <div>
                          <p className="text-[11px] text-slate-400">Stock initial</p>
                          <p className="text-lg font-black text-slate-800">
                            {initial === null ? '—' : fmtNumber(initial)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-400">Vendu</p>
                          <p className="text-lg font-black text-blue-600">{fmtNumber(product.soldQuantity)}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-400">Reste</p>
                          <p
                            className={`text-lg font-black ${
                              remaining !== null && remaining <= 0 ? 'text-red-600' : 'text-emerald-600'
                            }`}
                          >
                            {remaining === null ? '—' : fmtNumber(remaining)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-400">Montant</p>
                          <p className="text-sm font-black text-slate-800">{formatAmounts(product.amounts)}</p>
                        </div>
                      </div>

                      <div className="hidden text-slate-400 lg:block">
                        {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </div>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="space-y-4 bg-slate-50/60 px-4 pb-5 pt-1 md:px-5">
                      {product.lines.length === 0 ? (
                        <p className="py-3 text-sm text-slate-400">Aucune vente de ce produit sur la période.</p>
                      ) : (
                        <>
                          {/* Récap par utilisateur */}
                          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
                            <table className="w-full text-sm">
                              <thead className="bg-slate-50 text-left text-slate-500">
                                <tr>
                                  <th className="p-3">Utilisateur</th>
                                  <th className="p-3 text-right">Qté vendue</th>
                                  <th className="p-3 text-right">Montant</th>
                                </tr>
                              </thead>
                              <tbody>
                                {product.users.map((u) => (
                                  <tr key={u.userId} className="border-t border-slate-100">
                                    <td className="p-3 font-semibold text-slate-700">
                                      <span
                                        className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                                        style={{ backgroundColor: colorByUser.get(u.userId) }}
                                      />
                                      {u.userName}
                                    </td>
                                    <td className="p-3 text-right font-bold">{fmtNumber(u.quantity)}</td>
                                    <td className="p-3 text-right font-bold text-blue-600">
                                      {formatAmounts(u.amounts)}
                                    </td>
                                  </tr>
                                ))}
                                <tr className="border-t border-slate-100">
                                  <td className="p-3 font-semibold text-slate-500">Reste en stock</td>
                                  <td className="p-3 text-right font-bold text-emerald-600">
                                    {remaining === null ? '—' : fmtNumber(remaining)}
                                  </td>
                                  <td className="p-3" />
                                </tr>
                              </tbody>
                              <tfoot>
                                <tr className="border-t-2 border-slate-200 bg-slate-50">
                                  <td className="p-3 font-black text-slate-800">TOTAL VENDU</td>
                                  <td className="p-3 text-right font-black">{fmtNumber(product.soldQuantity)}</td>
                                  <td className="p-3 text-right font-black text-blue-700">
                                    {formatAmounts(product.amounts)}
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>

                          {/* Détail : qui, quand, combien */}
                          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
                            <table className="w-full text-sm">
                              <thead className="bg-slate-50 text-left text-slate-500">
                                <tr>
                                  <th className="p-3">Utilisateur</th>
                                  <th className="p-3">Date</th>
                                  <th className="p-3">Heure</th>
                                  <th className="p-3">Vente</th>
                                  <th className="p-3 text-right">Qté</th>
                                  <th className="p-3 text-right">Montant</th>
                                </tr>
                              </thead>
                              <tbody>
                                {product.lines.map((line) => (
                                  <tr key={line.key} className="border-t border-slate-100">
                                    <td className="p-3 font-semibold text-slate-700">
                                      <span
                                        className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                                        style={{ backgroundColor: colorByUser.get(line.userId) }}
                                      />
                                      {line.userName}
                                    </td>
                                    <td className="p-3">{fmtDate(line.timestamp)}</td>
                                    <td className="p-3">{fmtTime(line.timestamp)}</td>
                                    <td className="p-3 text-xs text-slate-400">#{line.reference || line.saleId.slice(0, 8)}</td>
                                    <td className="p-3 text-right font-bold">{fmtNumber(line.quantity)}</td>
                                    <td className="p-3 text-right font-bold text-blue-600">
                                      {formatMoney(line.amount, line.currency)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr className="border-t-2 border-slate-200 bg-slate-50">
                                  <td className="p-3 font-black text-slate-800" colSpan={4}>
                                    TOTAL
                                  </td>
                                  <td className="p-3 text-right font-black">{fmtNumber(product.soldQuantity)}</td>
                                  <td className="p-3 text-right font-black text-blue-700">
                                    {formatAmounts(product.amounts)}
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Total général */}
        {!loading && !error && visibleProducts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-slate-200 bg-slate-50 p-4 md:p-5">
            <span className="text-sm font-black text-slate-800">TOTAL GÉNÉRAL (tous produits, tous utilisateurs)</span>
            <span className="flex items-center gap-6 text-sm">
              <span>
                Quantité : <strong className="text-slate-800">{fmtNumber(grandQuantity)}</strong>
              </span>
              <span>
                Montant : <strong className="text-blue-700">{formatAmounts(grandAmounts)}</strong>
              </span>
            </span>
          </div>
        )}
      </div>

      <p className="px-2 text-xs text-slate-400">
        {stockAtPeriod
          ? 'Stock initial = stock avant les ventes de la période (début du jour, de la semaine, du mois ou de l\'année), relevé dans les mouvements de stock. Reste = stock à la fin de la période.'
          : 'Historique des mouvements indisponible : stock initial estimé (reste + quantités vendues).'}{' '}
        Les ventes annulées ou retournées au stock ne sont pas comptées.
      </p>
    </section>
  );
}
