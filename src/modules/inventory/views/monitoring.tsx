import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import {
  Activity,
  TrendingDown,
  Package,
  Users,
  DollarSign,
  ShoppingCart,
  BarChart3,
  PieChart,
  Download,
  RefreshCcw,
  Filter,
  FileText,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Grid,
  List,
  Maximize2,
  Minimize2,
  ArrowUpRight,
  ArrowDownRight,
  Building2,
  MapPin,
  ClipboardList,
  Search,
  X,
} from 'lucide-react';
import api from '@/api/client';
import { useAuthStore } from '@/store/useAuthStore';
import { usePharmacyConfig } from '@/hooks/usePharmacyConfig';
import { dashboardService } from '@/services/dashboardService';
import type { CurrencyBucket, DashboardStats } from '@/services/dashboardService';
import { saleService } from '@/services/saleService';
import type { SaleResponse } from '@/services/saleService';
import { inventoryService } from '@/services/inventoryService';
import { getPharmacies, getPharmacyBranches } from '@/services/pharmacyService';
import { getAuditLogs } from '@/services/auditService';
import type { AuditLog } from '@/services/auditService';
import type { InventoryCount, Product as StockProduct } from '@/types/inventory.types';
import { formatMoney, normalizeCurrency } from '@/modules/formatters';
import { formatNumber, formatDate } from '@/utils/formatters';

// ===========================================================================
// Types
// ===========================================================================

type DateRange = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom';
type Tab = 'overview' | 'sales' | 'products' | 'inventory' | 'expenses' | 'analytics' | 'alerts' | 'logs';
type Buckets = Record<string, CurrencyBucket>;

interface BranchRow {
  id: string; // '' = succursale courante (aucune succursale listée)
  name: string;
  city: string;
  pharmacyName: string;
  isActive: boolean;
}

interface BranchData {
  branch: BranchRow;
  buckets: Buckets;
  previous: Buckets;
  stats: DashboardStats | null;
}

interface AlertRow {
  id: string;
  type: 'danger' | 'warning' | 'info';
  message: string;
}

interface ExpenseRow {
  id: string;
  description: string;
  amount: number;
  currency?: string;
  expense_type: string;
  expense_date: string;
  approval_status: 'pending' | 'approved' | 'rejected';
  branch_name?: string;
  user_name?: string;
}

interface InventoryLine {
  productId: string;
  code: string;
  name: string;
  theoretical: number;
  actual: number;
  unitCost: number;
  currency: string;
}

interface MonitoringProps {
  tenantId: string;
}

// ===========================================================================
// Devises : on n'additionne jamais des FC avec des USD ou des EUR
// ===========================================================================

const FallbackCurrencyContext = createContext<string>('FC');

/** FC et CDF désignent la même devise (même affichage) : on les regroupe. */
const canonCurrency = (code?: string | null): string => {
  const c = normalizeCurrency(code);
  return c === 'CDF' ? 'FC' : c;
};

const CURRENCY_RANK: Record<string, number> = { FC: 0, USD: 1, EUR: 2 };
const sortCurrencies = <T,>(entries: Array<[string, T]>): Array<[string, T]> =>
  [...entries].sort(([a], [b]) => (CURRENCY_RANK[a] ?? 9) - (CURRENCY_RANK[b] ?? 9));

const BUCKET_KEYS: Array<keyof CurrencyBucket> = [
  'sales_amount', 'sales_count', 'revenue', 'cost', 'profit',
  'expenses_amount', 'expenses_count', 'debts_amount', 'debts_count',
  'returns_amount', 'returns_count',
];

const emptyBucket = (): CurrencyBucket => ({
  sales_amount: 0, sales_count: 0, revenue: 0, cost: 0, profit: 0,
  expenses_amount: 0, expenses_count: 0, debts_amount: 0, debts_count: 0,
  returns_amount: 0, returns_count: 0,
});

const mergeBuckets = (list: Buckets[]): Buckets => {
  const out: Buckets = {};
  for (const buckets of list) {
    for (const [code, bucket] of Object.entries(buckets ?? {})) {
      const key = canonCurrency(code);
      if (!out[key]) out[key] = emptyBucket();
      for (const k of BUCKET_KEYS) out[key][k] += Number(bucket?.[k] ?? 0);
    }
  }
  return out;
};

/** Extrait un champ de chaque devise : { FC: 1200, USD: 30 } */
const pick = (buckets: Buckets, field: keyof CurrencyBucket): Record<string, number> =>
  Object.fromEntries(Object.entries(buckets).map(([cur, b]) => [cur, Number(b[field] ?? 0)]));

const totalCount = (buckets: Buckets, field: keyof CurrencyBucket): number =>
  Object.values(buckets).reduce((sum, b) => sum + Number(b[field] ?? 0), 0);

const percentChange = (current: number, previous: number): number | null =>
  previous > 0 ? ((current - previous) / previous) * 100 : null;

const safePercent = (num: number, den: number): number => (den > 0 ? (num / den) * 100 : 0);

/** Une ligne par devise ; si aucune donnée, 0 dans la devise de repli. */
const MoneyStack = ({
  values,
  className = '',
  sign = '',
  showZeroCurrencies = false,
  deltas,
}: {
  values: Record<string, number>;
  className?: string;
  sign?: string;
  showZeroCurrencies?: boolean;
  deltas?: Record<string, number | null>;
}) => {
  const fallback = useContext(FallbackCurrencyContext);
  const entries = sortCurrencies(
    Object.entries(values).filter(([, v]) => showZeroCurrencies || Number(v) !== 0),
  );
  if (entries.length === 0) {
    return <p className={className}>{formatMoney(0, fallback)}</p>;
  }
  return (
    <>
      {entries.map(([cur, v]) => {
        const delta = deltas?.[cur];
        return (
          <p key={cur} className={className}>
            {sign}
            {formatMoney(v, cur)}
            {delta != null && (
              <span className={`ml-2 text-xs font-medium ${delta >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                {delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(1)}%
              </span>
            )}
          </p>
        );
      })}
    </>
  );
};

/** Pourcentages par devise : "28,4 % (FC) • 31,0 % (USD)" */
const PercentStack = ({ values, className = '' }: { values: Record<string, number>; className?: string }) => {
  const entries = sortCurrencies(Object.entries(values));
  if (entries.length === 0) return <p className={className}>0%</p>;
  return (
    <>
      {entries.map(([cur, v]) => (
        <p key={cur} className={className}>
          {v.toFixed(1)}%{entries.length > 1 && <span className="ml-1 text-xs font-medium text-slate-500">{cur}</span>}
        </p>
      ))}
    </>
  );
};

// ===========================================================================
// Dates
// ===========================================================================

const pad2 = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

interface Range {
  start_date?: string;
  end_date?: string;
}

const computeRange = (range: DateRange, customStart: string, customEnd: string): Range => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = isoDay(today);
  switch (range) {
    case 'today':
      return { start_date: end, end_date: end };
    case 'week': {
      const start = new Date(today);
      start.setDate(today.getDate() - ((today.getDay() + 6) % 7)); // lundi
      return { start_date: isoDay(start), end_date: end };
    }
    case 'month':
      return { start_date: isoDay(new Date(today.getFullYear(), today.getMonth(), 1)), end_date: end };
    case 'quarter':
      return {
        start_date: isoDay(new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1)),
        end_date: end,
      };
    case 'year':
      return { start_date: isoDay(new Date(today.getFullYear(), 0, 1)), end_date: end };
    case 'custom':
      return { start_date: customStart || undefined, end_date: customEnd || undefined };
  }
};

/** Période précédente de même durée, juste avant celle-ci. */
const previousRange = (r: Range): Range | null => {
  if (!r.start_date || !r.end_date) return null;
  const s = new Date(`${r.start_date}T00:00:00`);
  const e = new Date(`${r.end_date}T00:00:00`);
  const days = Math.round((e.getTime() - s.getTime()) / 86_400_000) + 1;
  if (!Number.isFinite(days) || days < 1) return null;
  const prevEnd = new Date(s);
  prevEnd.setDate(s.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevEnd.getDate() - (days - 1));
  return { start_date: isoDay(prevStart), end_date: isoDay(prevEnd) };
};

const formatDateTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('fr-FR');
};

// ===========================================================================
// Libellés
// ===========================================================================

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Espèces',
  mobile_money: 'Mobile Money',
  account: 'Compte client',
};
const paymentLabel = (sale: SaleResponse) =>
  sale.is_credit ? 'Crédit' : PAYMENT_LABELS[sale.payment_method] ?? sale.payment_method;

const SALE_STATUS: Record<string, { label: string; cls: string }> = {
  completed: { label: 'Terminé', cls: 'bg-green-100 text-green-700' },
  pending: { label: 'En attente', cls: 'bg-yellow-100 text-yellow-700' },
  cancelled: { label: 'Annulé', cls: 'bg-red-100 text-red-700' },
  refunded: { label: 'Remboursé', cls: 'bg-slate-100 text-slate-700' },
};

const EXPENSE_STATUS: Record<string, { label: string; cls: string }> = {
  approved: { label: 'Approuvée', cls: 'bg-green-100 text-green-700' },
  pending: { label: 'En attente', cls: 'bg-yellow-100 text-yellow-700' },
  rejected: { label: 'Rejetée', cls: 'bg-red-100 text-red-700' },
};

const COUNT_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'En attente', cls: 'bg-yellow-100 text-yellow-700' },
  in_progress: { label: 'En cours', cls: 'bg-blue-100 text-blue-700' },
  completed: { label: 'Terminé', cls: 'bg-green-100 text-green-700' },
  validated: { label: 'Validé', cls: 'bg-green-100 text-green-700' },
  cancelled: { label: 'Annulé', cls: 'bg-red-100 text-red-700' },
};

const STOCK_STATUS: Record<string, { label: string; cls: string }> = {
  in_stock: { label: 'En stock', cls: 'bg-green-100 text-green-700' },
  low_stock: { label: 'Stock bas', cls: 'bg-orange-100 text-orange-700' },
  out_of_stock: { label: 'Rupture', cls: 'bg-red-100 text-red-700' },
  over_stock: { label: 'Surstock', cls: 'bg-blue-100 text-blue-700' },
};

const categoryName = (c: StockProduct['category']): string =>
  !c ? '—' : typeof c === 'string' ? c : c.name;

const errorMessage = (e: unknown, fallback: string): string => {
  const err = e as { response?: { data?: { detail?: unknown } }; message?: string };
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  return err?.message || fallback;
};

const TH = 'px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase';
const CARD = 'bg-white rounded-xl border border-slate-200 p-6';

const Empty = ({ text }: { text: string }) => (
  <div className="px-6 py-10 text-center text-sm text-slate-400">{text}</div>
);

// Barres horizontales : une série par devise (jamais mélangées)
const BranchBars = ({ rows }: { rows: Array<{ name: string; buckets: Buckets }> }) => {
  const currencies = sortCurrencies(
    Object.entries(
      rows.reduce<Record<string, number>>((acc, r) => {
        for (const cur of Object.keys(r.buckets)) acc[cur] = 1;
        return acc;
      }, {}),
    ),
  ).map(([cur]) => cur);

  if (currencies.length === 0) return <Empty text="Aucune vente sur la période" />;

  return (
    <div className="space-y-6">
      {currencies.map((cur) => {
        const values = rows.map((r) => ({ name: r.name, value: Number(r.buckets[cur]?.revenue ?? 0) }));
        const max = Math.max(...values.map((v) => v.value), 1);
        return (
          <div key={cur}>
            {currencies.length > 1 && <p className="text-xs font-semibold text-slate-500 mb-2">{cur}</p>}
            <div className="space-y-2">
              {values.map((v) => (
                <div key={v.name}>
                  <div className="flex justify-between text-xs text-slate-600 mb-1">
                    <span>{v.name}</span>
                    <span className="font-medium">{formatMoney(v.value, cur)}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-500 rounded-full" style={{ width: `${(v.value / max) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ===========================================================================
// Composant principal
// ===========================================================================

const ITEMS_PER_PAGE = 20;

const Monitoring = ({ tenantId }: MonitoringProps) => {
  const { user } = useAuthStore();
  const { primaryCurrency } = usePharmacyConfig(user?.pharmacy_id ?? undefined);
  const fallbackCurrency = canonCurrency(primaryCurrency);

  // --- Interface ---
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedTab, setSelectedTab] = useState<Tab>('overview');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [dateRange, setDateRange] = useState<DateRange>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [stockFilter, setStockFilter] = useState<string>('low_stock');
  const [currentPage, setCurrentPage] = useState(1);

  // --- Données ---
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [branchesLoaded, setBranchesLoaded] = useState(false);
  const [branchData, setBranchData] = useState<BranchData[]>([]);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [sales, setSales] = useState<SaleResponse[]>([]);
  const [salesTotal, setSalesTotal] = useState(0);
  const [salesLoading, setSalesLoading] = useState(false);

  const [products, setProducts] = useState<Array<StockProduct & { branchName: string }>>([]);
  const [stockValue, setStockValue] = useState<Record<string, { purchase: number; selling: number }>>({});
  const [productsLoading, setProductsLoading] = useState(false);

  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [expensesLoading, setExpensesLoading] = useState(false);

  const [inventories, setInventories] = useState<InventoryCount[]>([]);
  const [inventoriesLoading, setInventoriesLoading] = useState(false);

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // --- Inventaire (modal) ---
  const [showInventoryModal, setShowInventoryModal] = useState(false);
  const [inventoryLines, setInventoryLines] = useState<InventoryLine[]>([]);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [inventorySearch, setInventorySearch] = useState('');
  const [inventoryBranch, setInventoryBranch] = useState<BranchRow | null>(null);
  const [applyAdjustments, setApplyAdjustments] = useState(false);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventorySaving, setInventorySaving] = useState(false);
  const [inventoryError, setInventoryError] = useState<string | null>(null);

  const range = useMemo(() => computeRange(dateRange, customStart, customEnd), [dateRange, customStart, customEnd]);
  const rangeKey = `${range.start_date ?? ''}|${range.end_date ?? ''}`;
  const branchParam = selectedBranch === 'all' || selectedBranch === '' ? undefined : selectedBranch;

  /** Succursales ciblées par la sélection courante. */
  const targets = useMemo(
    () => (branchParam ? branches.filter((b) => b.id === branchParam) : branches),
    [branches, branchParam],
  );

  // Recherche : on attend la fin de la frappe avant d'interroger le serveur
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 400);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // Toute modification de filtre ramène à la première page
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedBranch, rangeKey, debouncedSearch]);

  // ---------------------------------------------------------------------
  // 1) Pharmacies -> succursales (liste réelle du compte)
  // ---------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pharmacies = await getPharmacies(true);
        const lists = await Promise.allSettled(pharmacies.map((p) => getPharmacyBranches(p.id, true)));
        const rows: BranchRow[] = [];
        lists.forEach((res, i) => {
          if (res.status !== 'fulfilled') return;
          const pharmacy = pharmacies[i];
          for (const b of res.value) {
            rows.push({
              id: b.id,
              name: b.name,
              city: b.city || '',
              pharmacyName: pharmacy.name || pharmacy.nom || '',
              isActive: b.is_active,
            });
          }
        });
        if (cancelled) return;
        // Aucun listing de succursale : on se rabat sur la succursale courante (id vide)
        setBranches(
          rows.length > 0
            ? rows
            : [{ id: '', name: user?.branch_name || 'Succursale courante', city: '', pharmacyName: '', isActive: true }],
        );
      } catch {
        // Listing indisponible : on affiche au moins la succursale courante
        if (!cancelled) {
          setBranches([
            { id: '', name: user?.branch_name || 'Succursale courante', city: '', pharmacyName: '', isActive: true },
          ]);
        }
      } finally {
        if (!cancelled) setBranchesLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tenantId, user?.branch_name]);

  // ---------------------------------------------------------------------
  // 2) Indicateurs par succursale : résumé par devise + compteurs + alertes
  // ---------------------------------------------------------------------
  const loadKey = useRef(0);
  useEffect(() => {
    if (!branchesLoaded) return;
    const myKey = ++loadKey.current;
    const isFirst = initialLoading;
    if (!isFirst) setRefreshing(true);

    (async () => {
      const prevRange = previousRange(range);
      const results = await Promise.all(
        targets.map(async (branch) => {
          const bid = branch.id || undefined;
          const [summary, previous, stats, alertsRes] = await Promise.allSettled([
            dashboardService.getCurrencySummary({ branch_id: bid, ...range }),
            prevRange
              ? dashboardService.getCurrencySummary({ branch_id: bid, ...prevRange })
              : Promise.resolve(null),
            dashboardService.getDashboardStats({ branch_id: bid }),
            dashboardService.getAlerts({ branch_id: bid, limit: 50 }),
          ]);
          return { branch, summary, previous, stats, alertsRes };
        }),
      );
      if (myKey !== loadKey.current) return; // une requête plus récente a pris le relais

      const rows: BranchData[] = [];
      const alertRows: AlertRow[] = [];
      let failures = 0;
      let attempts = 0;

      for (const r of results) {
        attempts += 1;
        if (r.summary.status === 'rejected') failures += 1;
        rows.push({
          branch: r.branch,
          buckets: r.summary.status === 'fulfilled' ? mergeBuckets([r.summary.value.by_currency ?? {}]) : {},
          previous:
            r.previous.status === 'fulfilled' && r.previous.value
              ? mergeBuckets([r.previous.value.by_currency ?? {}])
              : {},
          stats: r.stats.status === 'fulfilled' ? r.stats.value : null,
        });
        if (r.alertsRes.status === 'fulfilled') {
          for (const a of r.alertsRes.value.alerts ?? []) {
            if (a.is_resolved) continue;
            alertRows.push({
              id: `${r.branch.id}-${a.id}`,
              type: a.severity === 'high' ? 'danger' : a.severity === 'medium' ? 'warning' : 'info',
              message: `${results.length > 1 ? `${r.branch.name} : ` : ''}${a.message || a.title}`,
            });
          }
        }
      }

      setBranchData(rows);
      setAlerts(alertRows);
      setError(attempts > 0 && failures === attempts ? 'Erreur lors du chargement des données' : null);
      setInitialLoading(false);
      setRefreshing(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchesLoaded, targets, rangeKey, refreshTick]);

  // Rafraîchissement automatique toutes les 60 s
  useEffect(() => {
    const id = setInterval(() => setRefreshTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  const refreshData = useCallback(() => setRefreshTick((t) => t + 1), []);

  // ---------------------------------------------------------------------
  // 3) Données par onglet (chargées uniquement quand l'onglet est ouvert)
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!branchesLoaded || selectedTab !== 'sales') return;
    let cancelled = false;
    setSalesLoading(true);
    saleService
      .getSales({
        branch_id: branchParam,
        ...range,
        page: currentPage,
        limit: ITEMS_PER_PAGE,
        search: debouncedSearch || undefined,
        sort_by: 'created_at',
        sort_order: 'desc',
      })
      .then((res) => {
        if (cancelled) return;
        setSales(res.items ?? []);
        setSalesTotal(res.total ?? 0);
      })
      .catch(() => {
        if (!cancelled) {
          setSales([]);
          setSalesTotal(0);
        }
      })
      .finally(() => !cancelled && setSalesLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchesLoaded, selectedTab, branchParam, rangeKey, currentPage, debouncedSearch, refreshTick]);

  useEffect(() => {
    if (!branchesLoaded || selectedTab !== 'products') return;
    let cancelled = false;
    setProductsLoading(true);
    (async () => {
      const perBranch = Math.max(5, Math.ceil(30 / Math.max(targets.length, 1)));
      const [lists, summaries] = await Promise.all([
        Promise.allSettled(
          targets.map((b) =>
            inventoryService.getProducts({
              branch_id: b.id || undefined,
              limit: perBranch,
              stock_status: stockFilter || undefined,
              sort_by: 'quantity',
              sort_order: 'asc',
            }),
          ),
        ),
        Promise.allSettled(targets.map((b) => inventoryService.getProductsSummary({ branch_id: b.id || undefined }))),
      ]);
      if (cancelled) return;

      const rows: Array<StockProduct & { branchName: string }> = [];
      lists.forEach((res, i) => {
        if (res.status !== 'fulfilled') return;
        for (const p of res.value.products ?? []) rows.push({ ...p, branchName: targets[i].name });
      });
      setProducts(rows);

      const value: Record<string, { purchase: number; selling: number }> = {};
      for (const s of summaries) {
        if (s.status !== 'fulfilled') continue;
        for (const [cur, t] of Object.entries(s.value.by_currency ?? {})) {
          const key = canonCurrency(cur);
          value[key] ??= { purchase: 0, selling: 0 };
          value[key].purchase += Number(t.total_value_purchase ?? 0);
          value[key].selling += Number(t.total_value_selling ?? 0);
        }
      }
      setStockValue(value);
      setProductsLoading(false);
    })().catch(() => !cancelled && setProductsLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchesLoaded, selectedTab, targets, stockFilter, refreshTick]);

  useEffect(() => {
    if (!branchesLoaded || selectedTab !== 'expenses') return;
    let cancelled = false;
    setExpensesLoading(true);
    api
      .get<{ items?: ExpenseRow[] }>('/expenses', {
        params: {
          branch_id: branchParam,
          ...range,
          page: 1,
          per_page: 50,
          sort_by: 'expense_date',
          sort_desc: true,
        },
      })
      .then((res) => !cancelled && setExpenses(res.data?.items ?? []))
      .catch(() => !cancelled && setExpenses([]))
      .finally(() => !cancelled && setExpensesLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchesLoaded, selectedTab, branchParam, rangeKey, refreshTick]);

  useEffect(() => {
    if (selectedTab !== 'inventory') return;
    let cancelled = false;
    setInventoriesLoading(true);
    inventoryService
      .getInventoryCounts({ limit: 20 })
      .then((res) => !cancelled && setInventories(res.inventories ?? []))
      .catch(() => !cancelled && setInventories([]))
      .finally(() => !cancelled && setInventoriesLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedTab, refreshTick]);

  useEffect(() => {
    if (selectedTab !== 'logs') return;
    let cancelled = false;
    setLogsLoading(true);
    getAuditLogs()
      .then((res) => !cancelled && setLogs(Array.isArray(res) ? res : []))
      .catch(() => !cancelled && setLogs([]))
      .finally(() => !cancelled && setLogsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedTab, refreshTick]);

  // ---------------------------------------------------------------------
  // Agrégats pour l'affichage
  // ---------------------------------------------------------------------
  const totals = useMemo(() => mergeBuckets(branchData.map((d) => d.buckets)), [branchData]);
  const previousTotals = useMemo(() => mergeBuckets(branchData.map((d) => d.previous)), [branchData]);

  const counts = useMemo(() => {
    const sum = (f: (s: DashboardStats) => number) =>
      branchData.reduce((acc, d) => acc + (d.stats ? Number(f(d.stats) ?? 0) : 0), 0);
    const withStats = branchData.filter((d) => d.stats);
    return {
      products: sum((s) => s.total_products),
      lowStock: sum((s) => s.low_stock_count),
      outOfStock: sum((s) => s.out_of_stock_count),
      expired: sum((s) => s.expired_count),
      customers: sum((s) => s.total_customers),
      turnover: withStats.length
        ? withStats.reduce((acc, d) => acc + Number(d.stats?.stock_turnover ?? 0), 0) / withStats.length
        : 0,
    };
  }, [branchData]);

  const revenueDeltas = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const [cur, b] of Object.entries(totals)) out[cur] = percentChange(b.revenue, previousTotals[cur]?.revenue ?? 0);
    return out;
  }, [totals, previousTotals]);

  const salesCount = totalCount(totals, 'sales_count');
  const salesCountDelta = percentChange(salesCount, totalCount(previousTotals, 'sales_count'));

  const averageBasket = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(totals).map(([cur, b]) => [cur, b.sales_count > 0 ? b.revenue / b.sales_count : 0]),
      ),
    [totals],
  );
  const grossMargin = useMemo(
    () => Object.fromEntries(Object.entries(totals).map(([cur, b]) => [cur, safePercent(b.profit, b.revenue)])),
    [totals],
  );
  const expenseRatio = useMemo(
    () => Object.fromEntries(Object.entries(totals).map(([cur, b]) => [cur, safePercent(b.expenses_amount, b.revenue)])),
    [totals],
  );

  // Filtres appliqués à la page de ventes déjà chargée (statut / paiement)
  const visibleSales = useMemo(
    () =>
      sales.filter(
        (s) =>
          (statusFilter.length === 0 || statusFilter.includes(s.status)) &&
          (paymentFilter.length === 0 || paymentFilter.includes(s.is_credit ? 'credit' : s.payment_method)),
      ),
    [sales, statusFilter, paymentFilter],
  );

  const totalPages = Math.max(1, Math.ceil(salesTotal / ITEMS_PER_PAGE));

  // ---------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------
  const exportData = async (format: 'csv' | 'excel' | 'pdf') => {
    try {
      const blob = await saleService.exportSales({ format, branch_id: branchParam, ...range });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ventes_${new Date().toISOString().slice(0, 10)}.${format === 'excel' ? 'xlsx' : format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      setError(errorMessage(e, "Impossible d'exporter les ventes"));
    }
  };

  const startInventory = async () => {
    const branch = branchParam ? branches.find((b) => b.id === branchParam) : branches[0];
    if (!branch) return;
    setInventoryBranch(branch);
    setInventoryError(null);
    setInventoryLines([]);
    setTouched(new Set());
    setInventorySearch('');
    setApplyAdjustments(false);
    setShowInventoryModal(true);
    setInventoryLoading(true);
    try {
      const res = await inventoryService.getProducts({
        branch_id: branch.id || undefined,
        limit: 200,
        sort_by: 'name',
        sort_order: 'asc',
      });
      setInventoryLines(
        (res.products ?? []).map((p) => ({
          productId: String(p.id),
          code: p.code,
          name: p.name,
          theoretical: Number(p.quantity ?? 0),
          actual: Number(p.quantity ?? 0),
          unitCost: Number(p.purchase_price ?? 0),
          currency: canonCurrency(p.currency ?? fallbackCurrency),
        })),
      );
    } catch (e) {
      setInventoryError(errorMessage(e, 'Impossible de charger les produits de la succursale'));
    } finally {
      setInventoryLoading(false);
    }
  };

  const updateInventoryLine = (productId: string, actual: number) => {
    setInventoryLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, actual } : l)));
    setTouched((prev) => new Set(prev).add(productId));
  };

  const saveInventory = async () => {
    const counted = inventoryLines.filter((l) => touched.has(l.productId));
    if (counted.length === 0) {
      setInventoryError('Saisissez au moins une quantité comptée.');
      return;
    }
    setInventorySaving(true);
    setInventoryError(null);
    try {
      const created = await inventoryService.createInventoryCount({
        count_date: new Date().toISOString(),
        location: inventoryBranch?.name,
      });
      const id = created.inventory.id;
      for (const line of counted) {
        await inventoryService.addInventoryItem(String(id), line.productId, line.actual);
      }
      await inventoryService.completeInventoryCount(String(id), applyAdjustments);
      setShowInventoryModal(false);
      setRefreshTick((t) => t + 1);
    } catch (e) {
      setInventoryError(errorMessage(e, "Erreur lors de l'enregistrement de l'inventaire"));
    } finally {
      setInventorySaving(false);
    }
  };

  /** Écart de valeur par devise (écart de quantité × prix d'achat, dans la devise du produit). */
  const inventoryDiff = useMemo(() => {
    const out: Record<string, number> = {};
    for (const l of inventoryLines) {
      if (!touched.has(l.productId)) continue;
      out[l.currency] = (out[l.currency] ?? 0) + (l.actual - l.theoretical) * l.unitCost;
    }
    return out;
  }, [inventoryLines, touched]);

  // ---------------------------------------------------------------------
  // Rendu
  // ---------------------------------------------------------------------
  if (initialLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <RefreshCcw className="w-8 h-8 text-blue-600 animate-spin" />
        <p className="text-slate-600">Chargement du tableau de bord...</p>
      </div>
    );
  }

  if (error && branchData.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="bg-white rounded-xl shadow-lg p-8 max-w-md text-center">
          <AlertTriangle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-800 mb-2">Erreur</h2>
          <p className="text-slate-600 mb-4">{error}</p>
          <button onClick={refreshData} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: Tab; label: string; icon: ReactNode }> = [
    { id: 'overview', label: "Vue d'ensemble", icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'sales', label: 'Ventes', icon: <ShoppingCart className="w-4 h-4" /> },
    { id: 'products', label: 'Produits & Stocks', icon: <Package className="w-4 h-4" /> },
    { id: 'inventory', label: 'Inventaire', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'expenses', label: 'Dépenses', icon: <TrendingDown className="w-4 h-4" /> },
    { id: 'analytics', label: 'Analyses', icon: <PieChart className="w-4 h-4" /> },
    { id: 'alerts', label: 'Alertes', icon: <Bell className="w-4 h-4" /> },
    { id: 'logs', label: "Journal d'activité", icon: <FileText className="w-4 h-4" /> },
  ];

  const periodLabel: Record<DateRange, string> = {
    today: "aujourd'hui",
    week: 'cette semaine',
    month: 'ce mois',
    quarter: 'ce trimestre',
    year: 'cette année',
    custom: 'la période',
  };

  const Delta = ({ value }: { value: number | null }) =>
    value == null ? (
      <span className="text-xs text-slate-400">Pas de période précédente comparable</span>
    ) : (
      <div className="flex items-center gap-1 mt-2">
        {value >= 0 ? <ArrowUpRight className="w-3 h-3 text-green-500" /> : <ArrowDownRight className="w-3 h-3 text-red-500" />}
        <span className="text-xs text-slate-500">
          {value >= 0 ? '+' : ''}
          {value.toFixed(1)}% vs période précédente
        </span>
      </div>
    );

  return (
    <FallbackCurrencyContext.Provider value={fallbackCurrency}>
      <div className={`min-h-screen bg-slate-50 ${fullscreen ? 'fixed inset-0 z-50 overflow-auto' : ''}`}>
        {/* En-tête */}
        <div className="bg-white border-b border-slate-200 sticky top-0 z-40">
          <div className="px-6 py-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                  <Activity className="w-6 h-6 text-blue-600" />
                  Monitoring Multi-Pharmacies
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Vue globale de toutes vos pharmacies • Dernière mise à jour : {new Date().toLocaleString('fr-FR')}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
                  className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
                  title={viewMode === 'grid' ? 'Vue liste' : 'Vue grille'}
                >
                  {viewMode === 'grid' ? <List className="w-5 h-5" /> : <Grid className="w-5 h-5" />}
                </button>
                <button
                  onClick={() => setFullscreen(!fullscreen)}
                  className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
                  title={fullscreen ? 'Quitter plein écran' : 'Plein écran'}
                >
                  {fullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
                </button>
                <button
                  onClick={refreshData}
                  disabled={refreshing}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50"
                >
                  <RefreshCcw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  {refreshing ? 'Rafraîchissement...' : 'Rafraîchir'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 mt-4 border-b border-slate-200 overflow-x-auto">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelectedTab(t.id)}
                  className={`px-4 py-2 text-sm font-medium transition-colors relative whitespace-nowrap ${
                    selectedTab === t.id
                      ? 'text-blue-600 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-blue-600'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {t.icon}
                    {t.label}
                    {t.id === 'alerts' && alerts.length > 0 && (
                      <span className="min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-red-600 text-white text-xs font-semibold">
                        {alerts.length}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
          )}

          {/* Barre de filtres */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 mb-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3 flex-1 flex-wrap">
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                >
                  <option value="all">Toutes les succursales</option>
                  {branches.map((b) => (
                    <option key={b.id || 'current'} value={b.id || 'all'}>
                      {b.pharmacyName && b.pharmacyName !== b.name ? `${b.pharmacyName} – ${b.name}` : b.name}
                    </option>
                  ))}
                </select>

                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as DateRange)}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                >
                  <option value="today">Aujourd'hui</option>
                  <option value="week">Cette semaine</option>
                  <option value="month">Ce mois</option>
                  <option value="quarter">Ce trimestre</option>
                  <option value="year">Cette année</option>
                  <option value="custom">Personnalisé</option>
                </select>

                {dateRange === 'custom' && (
                  <>
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                    />
                    <span className="text-slate-400 text-sm">→</span>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                    />
                  </>
                )}

                <div className="flex-1 max-w-md relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Rechercher une vente (n° de facture, client)..."
                    className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${
                    showFilters ? 'bg-blue-50 text-blue-600' : 'hover:bg-slate-100'
                  }`}
                >
                  <Filter className="w-4 h-4" />
                  Filtres
                </button>
                <button
                  onClick={() => exportData('excel')}
                  className="flex items-center gap-2 px-3 py-2 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Exporter les ventes
                </button>
              </div>
            </div>

            {showFilters && (
              <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Méthode de paiement (ventes)</label>
                  <select
                    multiple
                    value={paymentFilter}
                    onChange={(e) => setPaymentFilter(Array.from(e.target.selectedOptions, (o) => o.value))}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                  >
                    <option value="cash">Espèces</option>
                    <option value="mobile_money">Mobile Money</option>
                    <option value="account">Compte client</option>
                    <option value="credit">Crédit</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Statut (ventes)</label>
                  <select
                    multiple
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(Array.from(e.target.selectedOptions, (o) => o.value))}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                  >
                    <option value="completed">Terminé</option>
                    <option value="pending">En attente</option>
                    <option value="cancelled">Annulé</option>
                    <option value="refunded">Remboursé</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* ============================ VUE D'ENSEMBLE ============================ */}
          {selectedTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className={CARD}>
                  <div className="p-2 bg-blue-100 rounded-lg w-fit mb-4">
                    <DollarSign className="w-5 h-5 text-blue-600" />
                  </div>
                  <MoneyStack values={pick(totals, 'revenue')} className="text-2xl font-bold text-slate-800" deltas={revenueDeltas} />
                  <p className="text-sm text-slate-500">Chiffre d'affaires ({periodLabel[dateRange]})</p>
                </div>

                <div className={CARD}>
                  <div className="p-2 bg-green-100 rounded-lg w-fit mb-4">
                    <ShoppingCart className="w-5 h-5 text-green-600" />
                  </div>
                  <p className="text-2xl font-bold text-slate-800">{formatNumber(salesCount)}</p>
                  <p className="text-sm text-slate-500">Nombre de ventes</p>
                  <Delta value={salesCountDelta} />
                </div>

                <div className={CARD}>
                  <div className="p-2 bg-purple-100 rounded-lg w-fit mb-4">
                    <Package className="w-5 h-5 text-purple-600" />
                  </div>
                  <p className="text-2xl font-bold text-slate-800">{formatNumber(counts.products)}</p>
                  <p className="text-sm text-slate-500">Produits en stock</p>
                </div>

                <div className={CARD}>
                  <div className="p-2 bg-yellow-100 rounded-lg w-fit mb-4">
                    <Users className="w-5 h-5 text-yellow-600" />
                  </div>
                  <p className="text-2xl font-bold text-slate-800">{formatNumber(counts.customers)}</p>
                  <p className="text-sm text-slate-500">Clients</p>
                </div>
              </div>

              {/* Succursales */}
              <div className={viewMode === 'grid' ? 'grid grid-cols-1 lg:grid-cols-3 gap-6' : 'space-y-4'}>
                {branchData.map(({ branch, buckets, stats }) => (
                  <div key={branch.id || 'current'} className={CARD}>
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${branch.isActive ? 'bg-green-100' : 'bg-slate-100'}`}>
                          <Building2 className={`w-5 h-5 ${branch.isActive ? 'text-green-600' : 'text-slate-500'}`} />
                        </div>
                        <div>
                          <h3 className="font-semibold text-slate-800">{branch.name}</h3>
                          {(branch.city || branch.pharmacyName) && (
                            <p className="text-xs text-slate-500 flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {[branch.city, branch.pharmacyName].filter(Boolean).join(' • ')}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className={`w-2 h-2 rounded-full ${branch.isActive ? 'bg-green-500' : 'bg-red-500'}`} />
                        <span className="text-xs text-slate-500">{stats?.active_users ?? 0} en ligne</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 mb-4">
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <p className="text-xs text-slate-500">CA ({periodLabel[dateRange]})</p>
                        <MoneyStack values={pick(buckets, 'revenue')} className="font-semibold text-slate-800" />
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <p className="text-xs text-slate-500">Ventes</p>
                        <p className="font-semibold text-slate-800">{formatNumber(totalCount(buckets, 'sales_count'))}</p>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <p className="text-xs text-slate-500">Stock bas</p>
                        <p className={`font-semibold ${(stats?.low_stock_count ?? 0) > 0 ? 'text-orange-600' : 'text-slate-800'}`}>
                          {stats?.low_stock_count ?? 0}
                        </p>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <p className="text-xs text-slate-500">Expirés</p>
                        <p className={`font-semibold ${(stats?.expired_count ?? 0) > 0 ? 'text-red-600' : 'text-slate-800'}`}>
                          {stats?.expired_count ?? 0}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">Marge :</span>
                        <span className="font-medium text-green-600">
                          {Object.keys(buckets).length === 0
                            ? '—'
                            : sortCurrencies(Object.entries(buckets))
                                .map(([cur, b]) => `${safePercent(b.profit, b.revenue).toFixed(1)}%${Object.keys(buckets).length > 1 ? ` ${cur}` : ''}`)
                                .join(' • ')}
                        </span>
                      </div>
                      {branch.id && (
                        <button
                          onClick={() => {
                            setSelectedBranch(branch.id);
                            setSelectedTab('sales');
                          }}
                          className="text-blue-600 hover:text-blue-700 text-sm font-medium"
                        >
                          Voir détails
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {branchData.length > 1 && (
                <div className={CARD}>
                  <h3 className="font-semibold text-slate-800 mb-4">Chiffre d'affaires par succursale</h3>
                  <BranchBars rows={branchData.map((d) => ({ name: d.branch.name, buckets: d.buckets }))} />
                </div>
              )}
            </div>
          )}

          {/* ================================ VENTES ================================ */}
          {selectedTab === 'sales' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Chiffre d'affaires ({periodLabel[dateRange]})</p>
                  <MoneyStack values={pick(totals, 'revenue')} className="text-2xl font-bold text-slate-800" deltas={revenueDeltas} />
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Nombre de ventes</p>
                  <p className="text-2xl font-bold text-slate-800">{formatNumber(salesCount)}</p>
                  <Delta value={salesCountDelta} />
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Bénéfice brut</p>
                  <MoneyStack values={pick(totals, 'profit')} className="text-2xl font-bold text-green-600" />
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Panier moyen</p>
                  <MoneyStack values={averageBasket} className="text-2xl font-bold text-slate-800" />
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className={TH}>Facture</th>
                        <th className={TH}>Succursale</th>
                        <th className={TH}>Client</th>
                        <th className={TH}>Montant</th>
                        <th className={TH}>Paiement</th>
                        <th className={TH}>Statut</th>
                        <th className={TH}>Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {visibleSales.map((sale) => {
                        const st = SALE_STATUS[sale.status] ?? SALE_STATUS.refunded;
                        return (
                          <tr key={sale.id} className="hover:bg-slate-50">
                            <td className="px-6 py-4 text-sm font-medium text-slate-800">
                              {sale.invoice_number || sale.reference}
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-600">
                              {sale.branch_name || sale.pharmacy_name || '—'}
                            </td>
                            <td className="px-6 py-4">
                              <p className="text-sm font-medium text-slate-800">{sale.customer_name || 'Client comptoir'}</p>
                              {sale.customer_phone && <p className="text-xs text-slate-500">{sale.customer_phone}</p>}
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-slate-800">
                              {formatMoney(sale.total_amount, sale.currency ?? fallbackCurrency)}
                            </td>
                            <td className="px-6 py-4">
                              <span className="text-xs px-2 py-1 rounded-full bg-slate-100 text-slate-700">{paymentLabel(sale)}</span>
                            </td>
                            <td className="px-6 py-4">
                              <span className={`text-xs px-2 py-1 rounded-full ${st.cls}`}>{st.label}</span>
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-600">{formatDate(sale.created_at)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {salesLoading && <Empty text="Chargement des ventes..." />}
                  {!salesLoading && visibleSales.length === 0 && <Empty text="Aucune vente sur cette période" />}
                </div>

                <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
                  <p className="text-sm text-slate-500">
                    {salesTotal === 0
                      ? 'Aucune vente'
                      : `Affichage ${(currentPage - 1) * ITEMS_PER_PAGE + 1} à ${Math.min(currentPage * ITEMS_PER_PAGE, salesTotal)} sur ${salesTotal}`}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="px-3 py-1 border border-slate-200 rounded-lg disabled:opacity-50"
                    >
                      Précédent
                    </button>
                    <span className="px-3 py-1 bg-blue-50 text-blue-600 rounded-lg">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage((p) => p + 1)}
                      disabled={currentPage >= totalPages}
                      className="px-3 py-1 border border-slate-200 rounded-lg disabled:opacity-50"
                    >
                      Suivant
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============================ PRODUITS & STOCKS ============================ */}
          {selectedTab === 'products' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Total produits</p>
                  <p className="text-2xl font-bold text-slate-800">{formatNumber(counts.products)}</p>
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Stock bas</p>
                  <p className="text-2xl font-bold text-orange-600">{formatNumber(counts.lowStock)}</p>
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Rupture de stock</p>
                  <p className="text-2xl font-bold text-red-600">{formatNumber(counts.outOfStock)}</p>
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Expirés</p>
                  <p className="text-2xl font-bold text-red-600">{formatNumber(counts.expired)}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Valeur du stock (achat)</p>
                  <MoneyStack
                    values={Object.fromEntries(Object.entries(stockValue).map(([c, v]) => [c, v.purchase]))}
                    className="text-2xl font-bold text-slate-800"
                  />
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Valeur du stock (vente)</p>
                  <MoneyStack
                    values={Object.fromEntries(Object.entries(stockValue).map(([c, v]) => [c, v.selling]))}
                    className="text-2xl font-bold text-green-600"
                  />
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-3">
                  <label className="text-sm text-slate-500">Afficher</label>
                  <select
                    value={stockFilter}
                    onChange={(e) => setStockFilter(e.target.value)}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                  >
                    <option value="low_stock">Stock bas</option>
                    <option value="out_of_stock">Rupture</option>
                    <option value="">Tous les produits</option>
                  </select>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className={TH}>Produit</th>
                        <th className={TH}>Succursale</th>
                        <th className={TH}>Catégorie</th>
                        <th className={TH}>Stock</th>
                        <th className={TH}>Prix achat</th>
                        <th className={TH}>Prix vente</th>
                        <th className={TH}>Marge</th>
                        <th className={TH}>Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {products.map((p) => {
                        const qty = Number(p.quantity ?? 0);
                        const min = Number(p.minimum_stock ?? p.alert_threshold ?? 0);
                        const max = Number(p.maximum_stock ?? 0) || Math.max(qty, min * 2, 1);
                        const margin = p.purchase_price > 0 ? ((p.selling_price - p.purchase_price) / p.purchase_price) * 100 : 0;
                        const st = STOCK_STATUS[p.stock_status] ?? STOCK_STATUS.in_stock;
                        const tone = qty === 0 ? 'red' : qty <= min ? 'orange' : 'green';
                        return (
                          <tr key={`${p.branchName}-${p.id}`} className="hover:bg-slate-50">
                            <td className="px-6 py-4">
                              <p className="text-sm font-medium text-slate-800">{p.name}</p>
                              {p.batch_number && <p className="text-xs text-slate-500">Lot : {p.batch_number}</p>}
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-600">{p.branchName}</td>
                            <td className="px-6 py-4 text-sm text-slate-600">{categoryName(p.category)}</td>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-sm font-medium ${
                                    tone === 'red' ? 'text-red-600' : tone === 'orange' ? 'text-orange-600' : 'text-slate-800'
                                  }`}
                                >
                                  {qty}
                                </span>
                                <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      tone === 'red' ? 'bg-red-500' : tone === 'orange' ? 'bg-orange-500' : 'bg-green-500'
                                    }`}
                                    style={{ width: `${Math.min(100, (qty / max) * 100)}%` }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-600">{formatMoney(p.purchase_price, p.currency ?? fallbackCurrency)}</td>
                            <td className="px-6 py-4 text-sm font-medium text-slate-800">{formatMoney(p.selling_price, p.currency ?? fallbackCurrency)}</td>
                            <td className="px-6 py-4 text-sm font-medium text-green-600">{margin.toFixed(1)}%</td>
                            <td className="px-6 py-4">
                              <span className={`text-xs px-2 py-1 rounded-full ${st.cls}`}>{st.label}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {productsLoading && <Empty text="Chargement des produits..." />}
                  {!productsLoading && products.length === 0 && <Empty text="Aucun produit pour ce filtre" />}
                </div>
              </div>
            </div>
          )}

          {/* ================================ INVENTAIRE ================================ */}
          {selectedTab === 'inventory' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-slate-800">Gestion d'inventaire</h2>
                <button
                  onClick={startInventory}
                  disabled={branches.length === 0}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50"
                >
                  <ClipboardList className="w-4 h-4" />
                  Nouvel inventaire
                </button>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className={TH}>Date</th>
                        <th className={TH}>N°</th>
                        <th className={TH}>Lieu</th>
                        <th className={TH}>Produits comptés</th>
                        <th className={TH}>Écarts</th>
                        <th className={TH}>Valeur écart</th>
                        <th className={TH}>Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {inventories.map((inv) => {
                        const st = COUNT_STATUS[inv.status] ?? COUNT_STATUS.pending;
                        const diff = Number(inv.difference_value ?? 0);
                        return (
                          <tr key={inv.id} className="hover:bg-slate-50">
                            <td className="px-6 py-4 text-sm text-slate-600">{formatDate(inv.count_date)}</td>
                            <td className="px-6 py-4 text-sm font-medium text-slate-800">{inv.count_number}</td>
                            <td className="px-6 py-4 text-sm text-slate-600">{inv.location || '—'}</td>
                            <td className="px-6 py-4 text-sm text-slate-600">
                              {inv.counted_products} / {inv.total_products}
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-600">{inv.discrepancies}</td>
                            <td className={`px-6 py-4 text-sm font-medium ${diff < 0 ? 'text-red-600' : diff > 0 ? 'text-green-600' : 'text-slate-600'}`}>
                              {diff > 0 ? '+' : ''}
                              {formatMoney(diff, fallbackCurrency)}
                            </td>
                            <td className="px-6 py-4">
                              <span className={`text-xs px-2 py-1 rounded-full ${st.cls}`}>{st.label}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {inventoriesLoading && <Empty text="Chargement des inventaires..." />}
                  {!inventoriesLoading && inventories.length === 0 && <Empty text="Aucun inventaire enregistré" />}
                </div>
              </div>
            </div>
          )}

          {/* ================================ DÉPENSES ================================ */}
          {selectedTab === 'expenses' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Dépenses ({periodLabel[dateRange]})</p>
                  <MoneyStack values={pick(totals, 'expenses_amount')} className="text-2xl font-bold text-slate-800" />
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Nombre de dépenses</p>
                  <p className="text-2xl font-bold text-slate-800">{formatNumber(totalCount(totals, 'expenses_count'))}</p>
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Ratio dépenses / CA</p>
                  <PercentStack values={expenseRatio} className="text-2xl font-bold text-slate-800" />
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className={TH}>Date</th>
                        <th className={TH}>Succursale</th>
                        <th className={TH}>Type</th>
                        <th className={TH}>Description</th>
                        <th className={TH}>Montant</th>
                        <th className={TH}>Saisi par</th>
                        <th className={TH}>Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {expenses.map((e) => {
                        const st = EXPENSE_STATUS[e.approval_status] ?? EXPENSE_STATUS.pending;
                        return (
                          <tr key={e.id} className="hover:bg-slate-50">
                            <td className="px-6 py-4 text-sm text-slate-600">{formatDate(e.expense_date)}</td>
                            <td className="px-6 py-4 text-sm text-slate-800 font-medium">{e.branch_name || '—'}</td>
                            <td className="px-6 py-4 text-sm text-slate-600">{e.expense_type}</td>
                            <td className="px-6 py-4 text-sm text-slate-600">{e.description}</td>
                            <td className="px-6 py-4 text-sm font-medium text-red-600">
                              -{formatMoney(e.amount, e.currency ?? fallbackCurrency)}
                            </td>
                            <td className="px-6 py-4 text-sm text-slate-600">{e.user_name || '—'}</td>
                            <td className="px-6 py-4">
                              <span className={`text-xs px-2 py-1 rounded-full ${st.cls}`}>{st.label}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {expensesLoading && <Empty text="Chargement des dépenses..." />}
                  {!expensesLoading && expenses.length === 0 && <Empty text="Aucune dépense sur cette période" />}
                </div>
              </div>
            </div>
          )}

          {/* ================================ ANALYSES ================================ */}
          {selectedTab === 'analytics' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Panier moyen</p>
                  <MoneyStack values={averageBasket} className="text-2xl font-bold text-slate-800" />
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Marge brute</p>
                  <PercentStack values={grossMargin} className="text-2xl font-bold text-slate-800" />
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Ratio dépenses / CA</p>
                  <PercentStack values={expenseRatio} className="text-2xl font-bold text-slate-800" />
                </div>
                <div className={CARD}>
                  <p className="text-sm text-slate-500 mb-1">Rotation du stock</p>
                  <p className="text-2xl font-bold text-slate-800">{counts.turnover.toFixed(1)}</p>
                </div>
              </div>

              <div className={CARD}>
                <h3 className="font-semibold text-slate-800 mb-4">Répartition du chiffre d'affaires par succursale</h3>
                <BranchBars rows={branchData.map((d) => ({ name: d.branch.name, buckets: d.buckets }))} />
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200">
                  <h3 className="font-semibold text-slate-800">État des profits et pertes ({periodLabel[dateRange]})</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className={TH}>Succursale</th>
                        <th className={TH}>Devise</th>
                        <th className={TH}>Revenus</th>
                        <th className={TH}>Coût des ventes</th>
                        <th className={TH}>Bénéfice brut</th>
                        <th className={TH}>Marge brute</th>
                        <th className={TH}>Dépenses</th>
                        <th className={TH}>Bénéfice net</th>
                        <th className={TH}>Marge nette</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {branchData.flatMap(({ branch, buckets }) =>
                        sortCurrencies(Object.entries(buckets)).map(([cur, b]) => {
                          const net = b.profit - b.expenses_amount;
                          return (
                            <tr key={`${branch.id}-${cur}`} className="hover:bg-slate-50">
                              <td className="px-6 py-4 text-sm font-medium text-slate-800">{branch.name}</td>
                              <td className="px-6 py-4 text-sm text-slate-600">{cur}</td>
                              <td className="px-6 py-4 text-sm text-green-600">+{formatMoney(b.revenue, cur)}</td>
                              <td className="px-6 py-4 text-sm text-red-600">-{formatMoney(b.cost, cur)}</td>
                              <td className="px-6 py-4 text-sm font-medium text-green-600">{formatMoney(b.profit, cur)}</td>
                              <td className="px-6 py-4 text-sm">{safePercent(b.profit, b.revenue).toFixed(1)}%</td>
                              <td className="px-6 py-4 text-sm text-red-600">-{formatMoney(b.expenses_amount, cur)}</td>
                              <td className={`px-6 py-4 text-sm font-medium ${net >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                {formatMoney(net, cur)}
                              </td>
                              <td className="px-6 py-4 text-sm">{safePercent(net, b.revenue).toFixed(1)}%</td>
                            </tr>
                          );
                        }),
                      )}
                    </tbody>
                  </table>
                  {branchData.every((d) => Object.keys(d.buckets).length === 0) && (
                    <Empty text="Aucune donnée financière sur cette période" />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ============================ ALERTES ============================ */}
          {selectedTab === 'alerts' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {([
                  ['danger', 'Critiques', 'text-red-600'],
                  ['warning', 'Avertissements', 'text-yellow-600'],
                  ['info', 'Informations', 'text-blue-600'],
                ] as const).map(([type, label, color]) => (
                  <div key={type} className={CARD}>
                    <p className="text-sm text-slate-500">{label}</p>
                    <p className={`text-2xl font-bold mt-1 ${color}`}>
                      {alerts.filter((a) => a.type === type).length}
                    </p>
                  </div>
                ))}
              </div>

              {alerts.length === 0 ? (
                <div className={`${CARD} flex flex-col items-center justify-center py-12 text-center`}>
                  <CheckCircle2 className="w-10 h-10 text-green-500 mb-3" />
                  <p className="text-slate-700 font-medium">Aucune alerte active</p>
                  <p className="text-sm text-slate-500">Tout est en ordre pour le moment.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {[...alerts]
                    .sort((a, b) => ({ danger: 0, warning: 1, info: 2 })[a.type] - ({ danger: 0, warning: 1, info: 2 })[b.type])
                    .map((alert) => (
                      <div
                        key={alert.id}
                        className={`flex items-center gap-3 p-4 rounded-xl border ${
                          alert.type === 'danger'
                            ? 'bg-red-50 border-red-200 text-red-700'
                            : alert.type === 'warning'
                              ? 'bg-yellow-50 border-yellow-200 text-yellow-700'
                              : 'bg-blue-50 border-blue-200 text-blue-700'
                        }`}
                      >
                        <AlertTriangle className="w-5 h-5 shrink-0" />
                        <p className="text-sm flex-1">{alert.message}</p>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* ============================ JOURNAL D'ACTIVITÉ ============================ */}
          {selectedTab === 'logs' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h3 className="font-semibold text-slate-800">Journal d'activité</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className={TH}>Date/Heure</th>
                      <th className={TH}>Utilisateur</th>
                      <th className={TH}>Action</th>
                      <th className={TH}>Module</th>
                      <th className={TH}>Détails</th>
                      <th className={TH}>IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {logs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="px-6 py-4 text-sm text-slate-600">{formatDateTime(log.timestamp)}</td>
                        <td className="px-6 py-4 text-sm font-medium text-slate-800">{log.user_name}</td>
                        <td className="px-6 py-4">
                          <span className="text-xs px-2 py-1 rounded-full bg-blue-100 text-blue-700">{log.action}</span>
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600">{log.module}</td>
                        <td className="px-6 py-4 text-sm text-slate-600">{log.details}</td>
                        <td className="px-6 py-4 text-xs text-slate-500">{log.ip_address}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {logsLoading && <Empty text="Chargement du journal..." />}
                {!logsLoading && logs.length === 0 && <Empty text="Aucune activité enregistrée" />}
              </div>
            </div>
          )}
        </div>

        {/* ============================ MODAL INVENTAIRE ============================ */}
        {showInventoryModal && (
          <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between p-6 border-b border-slate-200">
                <div>
                  <h2 className="text-xl font-bold text-slate-800">Inventaire – {inventoryBranch?.name}</h2>
                  <p className="text-sm text-slate-500">{formatDate(new Date())}</p>
                </div>
                <button onClick={() => setShowInventoryModal(false)} className="p-2 hover:bg-slate-100 rounded-lg">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-6 pt-4">
                <input
                  type="text"
                  value={inventorySearch}
                  onChange={(e) => setInventorySearch(e.target.value)}
                  placeholder="Filtrer les produits..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                />
                {inventoryError && (
                  <div className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{inventoryError}</div>
                )}
              </div>

              <div className="p-6 overflow-auto flex-1">
                {inventoryLoading ? (
                  <Empty text="Chargement des produits..." />
                ) : (
                  <table className="w-full">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className={TH}>Produit</th>
                        <th className={TH}>Stock théorique</th>
                        <th className={TH}>Stock compté</th>
                        <th className={TH}>Écart</th>
                        <th className={TH}>Valeur écart</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {inventoryLines
                        .filter((l) => {
                          const q = inventorySearch.trim().toLowerCase();
                          return !q || l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q);
                        })
                        .map((l) => {
                          const diff = l.actual - l.theoretical;
                          return (
                            <tr key={l.productId}>
                              <td className="px-6 py-3 text-sm">
                                <p className="font-medium text-slate-800">{l.name}</p>
                                <p className="text-xs text-slate-500">{l.code}</p>
                              </td>
                              <td className="px-6 py-3 text-sm text-slate-600">{l.theoretical}</td>
                              <td className="px-6 py-3">
                                <input
                                  type="number"
                                  min={0}
                                  value={l.actual}
                                  onChange={(e) => updateInventoryLine(l.productId, Math.max(0, Number(e.target.value) || 0))}
                                  className="w-24 px-2 py-1 border border-slate-200 rounded-lg text-sm"
                                />
                              </td>
                              <td className={`px-6 py-3 text-sm font-medium ${diff < 0 ? 'text-red-600' : diff > 0 ? 'text-green-600' : 'text-slate-600'}`}>
                                {diff > 0 ? '+' : ''}
                                {diff}
                              </td>
                              <td className={`px-6 py-3 text-sm ${diff < 0 ? 'text-red-600' : diff > 0 ? 'text-green-600' : 'text-slate-600'}`}>
                                {diff > 0 ? '+' : ''}
                                {formatMoney(diff * l.unitCost, l.currency)}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="p-6 border-t border-slate-200">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="text-sm text-slate-600">
                    <p>
                      {touched.size} produit(s) compté(s) sur {inventoryLines.length}
                    </p>
                    <div className="flex items-start gap-2">
                      <span>Écart total :</span>
                      <div>
                        <MoneyStack values={inventoryDiff} className="font-semibold text-slate-800" showZeroCurrencies />
                      </div>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm text-slate-600">
                    <input
                      type="checkbox"
                      checked={applyAdjustments}
                      onChange={(e) => setApplyAdjustments(e.target.checked)}
                    />
                    Appliquer les ajustements au stock
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setShowInventoryModal(false)}
                      className="px-4 py-2 border border-slate-200 rounded-lg hover:bg-slate-50"
                    >
                      Annuler
                    </button>
                    <button
                      onClick={saveInventory}
                      disabled={inventorySaving || inventoryLoading}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                    >
                      {inventorySaving ? 'Enregistrement...' : "Enregistrer l'inventaire"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </FallbackCurrencyContext.Provider>
  );
};

export default Monitoring;
