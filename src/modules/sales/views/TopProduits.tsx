// TopProduits.tsx
// Rapports : classement de TOUS les produits (vendus, non vendus, jamais vendus)
// avec filtre « meilleurs produits » (10 / 25 / 50 / 100 / 500) et filtre de période
// (jour lundi→dimanche, semaine, mois janvier→décembre, année).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, Loader2, RefreshCw, Search } from 'lucide-react';
import api from '@/api/client';
import { formatMoney } from '@/modules/formatters';
import { PeriodPicker, toServerDate, usePeriodFilter } from './PeriodFilter';

type ProductStatus = 'sold' | 'not_sold' | 'never_sold';
type StatusFilter = 'all' | ProductStatus;
type TopFilter = 10 | 25 | 50 | 100 | 500 | 'all';
type SortKey = 'quantity' | 'revenue';
type SortDirection = 'desc' | 'asc'; // desc = plus vendus, asc = moins vendus

interface RankedProduct {
  product_id: string;
  name: string;
  code?: string | null;
  category?: string | null;
  currency?: string | null;
  stock: number; // reste actuel
  stock_before: number; // stock avant les ventes de la période
  stock_after: number; // stock à la fin de la période
  selling_price: number;
  period_quantity: number;
  period_revenue: number;
  period_sales: number;
  total_quantity: number;
  last_sale_at: string | null;
  status: ProductStatus;
}

const TOP_OPTIONS: TopFilter[] = [10, 25, 50, 100, 500, 'all'];
const PAGE_SIZE = 50;

const STATUS_META: Record<ProductStatus, { label: string; className: string }> = {
  sold: { label: 'Vendu', className: 'bg-emerald-100 text-emerald-700' },
  not_sold: { label: 'Non vendu', className: 'bg-amber-100 text-amber-700' },
  never_sold: { label: 'Jamais vendu', className: 'bg-red-100 text-red-700' },
};

const fmtNumber = (n: number) => new Intl.NumberFormat('fr-FR').format(n);

const fmtDateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

export default function TopProduits() {
  const period = usePeriodFilter('month');
  const { range } = period;

  const [products, setProducts] = useState<RankedProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [topFilter, setTopFilter] = useState<TopFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('quantity');
  const [direction, setDirection] = useState<SortDirection>('desc');
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/sales/product-ranking', {
        params: { start_date: toServerDate(range.start), end_date: toServerDate(range.end) },
      });
      setProducts(res.data?.items || []);
    } catch (e: any) {
      console.error('Erreur classement produits:', e);
      setError(e?.response?.data?.detail || 'Impossible de charger le classement des produits');
    } finally {
      setLoading(false);
    }
  }, [range.start, range.end]);

  useEffect(() => {
    void load();
  }, [load]);

  // Rang : vendus d'abord (par quantité ou CA), puis non vendus, puis jamais vendus
  const ranked = useMemo(() => {
    const order: Record<ProductStatus, number> = { sold: 0, not_sold: 1, never_sold: 2 };
    return [...products].sort((a, b) => {
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      if (a.status === 'sold') {
        const sign = direction === 'desc' ? 1 : -1; // asc = moins vendus d'abord
        const primary =
          sortKey === 'quantity'
            ? b.period_quantity - a.period_quantity
            : b.period_revenue - a.period_revenue;
        if (primary !== 0) return sign * primary;
        const secondary =
          sortKey === 'quantity'
            ? b.period_revenue - a.period_revenue
            : b.period_quantity - a.period_quantity;
        if (secondary !== 0) return sign * secondary;
      }
      if (a.status === 'not_sold') {
        const la = a.last_sale_at ? new Date(a.last_sale_at).getTime() : 0;
        const lb = b.last_sale_at ? new Date(b.last_sale_at).getTime() : 0;
        if (la !== lb) return lb - la; // vendu le plus récemment en premier
      }
      return a.name.localeCompare(b.name);
    });
  }, [products, sortKey, direction]);

  const counts = useMemo(
    () => ({
      all: products.length,
      sold: products.filter((p) => p.status === 'sold').length,
      not_sold: products.filter((p) => p.status === 'not_sold').length,
      never_sold: products.filter((p) => p.status === 'never_sold').length,
    }),
    [products]
  );

  // Rang global conservé même quand on filtre / cherche
  const rankById = useMemo(() => {
    const map = new Map<string, number>();
    ranked.forEach((p, i) => map.set(p.product_id, i + 1));
    return map;
  }, [ranked]);

  const filtered = useMemo(() => {
    let list = ranked;
    if (statusFilter !== 'all') list = list.filter((p) => p.status === statusFilter);
    const term = search.trim().toLowerCase();
    if (term) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(term) ||
          (p.code || '').toLowerCase().includes(term) ||
          (p.category || '').toLowerCase().includes(term)
      );
    }
    if (topFilter !== 'all') list = list.slice(0, topFilter);
    return list;
  }, [ranked, statusFilter, search, topFilter]);

  // Revenir à la première page quand les filtres changent
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [statusFilter, search, topFilter, sortKey, direction, range.start, range.end]);

  const totals = useMemo(() => {
    const byCurrency: Record<string, number> = {};
    let quantity = 0;
    let before = 0;
    let after = 0;
    let remaining = 0;
    filtered.forEach((p) => {
      quantity += p.period_quantity;
      before += p.stock_before;
      after += p.stock_after;
      remaining += p.stock;
      const cur = p.currency || 'FC';
      byCurrency[cur] = (byCurrency[cur] || 0) + p.period_revenue;
    });
    const amounts = Object.entries(byCurrency)
      .filter(([, v]) => v !== 0)
      .map(([cur, v]) => formatMoney(v, cur))
      .join(' + ');
    return { quantity, before, after, remaining, amounts: amounts || formatMoney(0, 'FC') };
  }, [filtered]);

  const exportCsv = () => {
    const header = ['Rang', 'Produit', 'Code', 'Catégorie', 'Statut', 'Stock avant', 'Qté vendue', 'Stock après', 'Reste', 'Montant', 'Devise', 'Dernière vente'];
    const rows = filtered.map((p) => [
      rankById.get(p.product_id) ?? '',
      p.name,
      p.code || '',
      p.category || '',
      STATUS_META[p.status].label,
      p.stock_before,
      p.period_quantity,
      p.stock_after,
      p.stock,
      p.period_revenue,
      p.currency || 'FC',
      p.last_sale_at ? new Date(p.last_sale_at).toLocaleString('fr-FR') : '',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `top_produits_${range.label.replace(/[^\w]+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusBtn = (value: StatusFilter, label: string, count: number) => (
    <button
      key={value}
      onClick={() => setStatusFilter(value)}
      className={`rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
        statusFilter === value ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
      }`}
    >
      {label} <span className="opacity-70">({fmtNumber(count)})</span>
    </button>
  );

  const shown = filtered.slice(0, visibleCount);

  return (
    <div className="rounded-2xl border border-slate-100 bg-white">
      <div className="space-y-4 border-b border-slate-100 p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-800">
              <BarChart3 size={20} className="text-blue-600" />
              Top des produits — tous les produits
            </h2>
            <p className="text-xs text-slate-400">{range.label}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void load()}
              disabled={loading}
              className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
            <button
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="flex items-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Download size={16} /> Exporter CSV
            </button>
          </div>
        </div>

        <PeriodPicker period={period} />

        {/* Meilleurs produits : 10 / 25 / 50 / 100 / 500 */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-slate-600">Meilleurs produits :</span>
          {TOP_OPTIONS.map((n) => (
            <button
              key={String(n)}
              onClick={() => setTopFilter(n)}
              className={`rounded-xl border px-3 py-2 text-sm font-bold transition-colors ${
                topFilter === n
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {n === 'all' ? 'Tous' : `Top ${n}`}
            </button>
          ))}
          <div className="ml-2 flex overflow-hidden rounded-xl border border-slate-200">
            {([['desc', 'Plus vendus'], ['asc', 'Moins vendus']] as const).map(([value, label]) => (
              <button
                key={value}
                onClick={() => setDirection(value)}
                className={`px-3 py-2 text-sm font-bold transition-colors ${
                  direction === value ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="ml-2 text-sm font-bold text-slate-600">Classer par :</span>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"
          >
            <option value="quantity">Quantité vendue</option>
            <option value="revenue">Chiffre d'affaires</option>
          </select>
        </div>

        {/* Statut */}
        <div className="flex flex-wrap items-center gap-2">
          {statusBtn('all', 'Tous les produits', counts.all)}
          {statusBtn('sold', 'Vendus', counts.sold)}
          {statusBtn('not_sold', 'Non vendus', counts.not_sold)}
          {statusBtn('never_sold', 'Jamais vendus', counts.never_sold)}
          <div className="relative ml-auto">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Produit, code, catégorie..."
              className="w-64 rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-10 text-slate-400">
          <Loader2 className="mr-2 animate-spin" size={20} /> Chargement...
        </div>
      ) : error ? (
        <div className="p-10 text-center">
          <p className="mb-3 text-red-500">{error}</p>
          <button onClick={() => void load()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white">
            Réessayer
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <p className="p-10 text-center text-slate-400">Aucun produit</p>
      ) : (
        <>
          <div className="overflow-x-auto p-5">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-slate-400">
                  <th className="py-3 pr-2 font-medium">Rang</th>
                  <th className="py-3 font-medium">Produit</th>
                  <th className="py-3 font-medium">Statut</th>
                  <th className="py-3 text-right font-medium">Stock avant</th>
                  <th className="py-3 text-right font-medium">Qté vendue</th>
                  <th className="py-3 text-right font-medium">Montant</th>
                  <th className="py-3 text-right font-medium">Stock après</th>
                  <th className="py-3 text-right font-medium">Reste</th>
                  <th className="py-3 pl-4 font-medium">Dernière vente</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => {
                  const meta = STATUS_META[p.status];
                  return (
                    <tr key={p.product_id} className="border-b border-slate-50 hover:bg-slate-50">
                      <td className="py-3 pr-2 font-medium text-slate-400">#{rankById.get(p.product_id)}</td>
                      <td className="py-3">
                        <p className="font-medium text-slate-700">{p.name}</p>
                        <p className="text-xs text-slate-400">
                          {[p.code, p.category].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${meta.className}`}>{meta.label}</span>
                      </td>
                      <td className="py-3 text-right">{fmtNumber(p.stock_before)}</td>
                      <td className="py-3 text-right font-bold text-blue-600">{fmtNumber(p.period_quantity)}</td>
                      <td className="py-3 text-right font-medium">
                        {formatMoney(p.period_revenue, p.currency || 'FC')}
                      </td>
                      <td className="py-3 text-right">{fmtNumber(p.stock_after)}</td>
                      <td className={`py-3 text-right font-bold ${p.stock <= 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        {fmtNumber(p.stock)}
                      </td>
                      <td className="py-3 pl-4 text-xs text-slate-500">
                        {p.status === 'never_sold' ? 'Jamais' : fmtDateTime(p.last_sale_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50">
                  <td className="py-3 pr-2 font-black text-slate-800" colSpan={3}>
                    TOTAL ({fmtNumber(filtered.length)} produit{filtered.length > 1 ? 's' : ''})
                  </td>
                  <td className="py-3 text-right font-black">{fmtNumber(totals.before)}</td>
                  <td className="py-3 text-right font-black">{fmtNumber(totals.quantity)}</td>
                  <td className="py-3 text-right font-black text-blue-700">{totals.amounts}</td>
                  <td className="py-3 text-right font-black">{fmtNumber(totals.after)}</td>
                  <td className="py-3 text-right font-black">{fmtNumber(totals.remaining)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {visibleCount < filtered.length && (
            <div className="flex items-center justify-center gap-3 border-t border-slate-100 p-4">
              <span className="text-xs text-slate-400">
                {fmtNumber(shown.length)} / {fmtNumber(filtered.length)} affichés
              </span>
              <button
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
              >
                Afficher {Math.min(PAGE_SIZE, filtered.length - visibleCount)} de plus
              </button>
              <button
                onClick={() => setVisibleCount(filtered.length)}
                className="rounded-xl px-3 py-2 text-sm font-bold text-blue-600 hover:bg-blue-50"
              >
                Tout afficher
              </button>
            </div>
          )}
        </>
      )}

      <p className="px-5 pb-4 text-xs text-slate-400">
        Stock avant = stock avant les ventes de la période · Stock après = stock à la fin de la période · Reste = stock
        actuel. « Non vendu » : déjà vendu auparavant mais pas sur cette période. « Jamais vendu » : aucune vente
        enregistrée. « Moins vendus » : les produits vendus classés du moins vendu au plus vendu, suivis des non vendus.
        Les ventes annulées ou retournées ne sont pas comptées.
      </p>
    </div>
  );
}
