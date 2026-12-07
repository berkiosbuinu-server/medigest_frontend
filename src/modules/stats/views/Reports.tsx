import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSalesReport } from '@/services/reportService';
import api from '@/api/client';
import { FileDown, Calendar, ArrowUpRight, ShoppingCart, RefreshCw, Package, Clock } from 'lucide-react';
import { toast } from 'sonner';

type Snapshot = {
  id: string; date: string; type: 'opening' | 'closing'; captured_at: string;
  timezone: string; product_count: number; total_quantity: number;
  products: Array<{ product_id: string; name: string; code?: string; quantity: number; purchase_price: number; selling_price: number; currency?: string }>;
};

export default function Reports() {
  const [period, setPeriod] = useState<'daily' | 'monthly' | 'yearly'>('daily');
  const [section, setSection] = useState<'sales' | 'inventory'>('sales');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const queryClient = useQueryClient();
  const { data: report, isLoading } = useQuery({ queryKey: ['sales-report', period], queryFn: () => getSalesReport(period), enabled: section === 'sales' });
  const { data: snapshotsData, isLoading: snapshotsLoading, refetch } = useQuery({
    queryKey: ['branch-inventory-snapshots', date],
    queryFn: async () => (await api.get('/inventory-report/snapshots', { params: { snapshot_date: date } })).data,
    enabled: section === 'inventory',
  });
  const snapshots: Snapshot[] = snapshotsData?.items || [];
  const createNow = async (type: 'opening' | 'closing') => {
    try {
      const { data } = await api.post('/inventory-report/snapshots/run-now', null, { params: { snapshot_type: type } });
      toast.success(data.message || 'Inventaire enregistré avec succès.');
      await queryClient.invalidateQueries({ queryKey: ['branch-inventory-snapshots'] });
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.detail || 'Impossible de générer cet inventaire.');
    }
  };
  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <h1 className="text-2xl font-bold text-slate-800">Rapports & Statistiques</h1>
      <div className="flex bg-white border border-slate-200 p-1 rounded-xl shadow-sm">
        <button onClick={() => setSection('sales')} className={`px-4 py-2 rounded-lg text-xs font-bold ${section === 'sales' ? 'bg-blue-600 text-white' : 'text-slate-500'}`}>Rapports de ventes</button>
        <button onClick={() => setSection('inventory')} className={`px-4 py-2 rounded-lg text-xs font-bold ${section === 'inventory' ? 'bg-blue-600 text-white' : 'text-slate-500'}`}>Stock avant / après opérations</button>
      </div>
    </div>
    {section === 'sales' ? <>
      <div className="flex justify-end"><div className="flex bg-white border border-slate-200 p-1 rounded-xl shadow-sm">{(['daily', 'monthly', 'yearly'] as const).map((p) => <button key={p} onClick={() => setPeriod(p)} className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${period === p ? 'bg-blue-600 text-white shadow-md' : 'text-slate-500 hover:text-slate-800'}`}>{p === 'daily' ? 'Jour' : p === 'monthly' ? 'Mois' : 'Année'}</button>)}</div></div>
      {isLoading ? <div className="h-64 flex items-center justify-center text-slate-400 italic">Génération du rapport...</div> : <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm"><div className="flex justify-between items-start"><div className="p-3 bg-green-50 text-green-600 rounded-2xl"><ArrowUpRight size={24}/></div><button className="text-slate-400 hover:text-blue-600" aria-label="Exporter"><FileDown size={20}/></button></div><p className="text-sm font-medium text-slate-500 mt-4">Ventes Totales ({period})</p><h3 className="text-2xl font-bold text-slate-800">{report?.total_sales?.toLocaleString() ?? 0} FG</h3></div>
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm"><div className="p-3 bg-blue-50 text-blue-600 rounded-2xl w-fit"><ShoppingCart size={24}/></div><p className="text-sm font-medium text-slate-500 mt-4">Transactions</p><h3 className="text-2xl font-bold text-slate-800">{report?.total_transactions ?? 0}</h3></div>
        </div>
        <div className="bg-blue-600 p-6 rounded-3xl text-white shadow-xl flex flex-col justify-between"><div><Calendar className="mb-4 opacity-60" size={32}/><p className="text-sm font-medium opacity-80">Meilleure vente</p><h3 className="text-xl font-bold mt-1">{report?.top_selling_product || 'N/A'}</h3></div></div>
      </div>}
    </> : <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-end justify-between gap-4">
        <div><label htmlFor="snapshot-date" className="block text-sm font-semibold text-slate-700 mb-1">Date de l'inventaire</label><input id="snapshot-date" type="date" value={date} onChange={e => setDate(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" /></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => createNow('opening')} className="px-3 py-2 rounded-lg bg-sky-600 text-white text-sm font-semibold">Générer stock d'ouverture</button><button onClick={() => createNow('closing')} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold">Générer stock de clôture</button><button onClick={() => refetch()} className="p-2 rounded-lg border border-slate-300" title="Actualiser"><RefreshCw size={18}/></button></div>
      </div>
      {snapshotsLoading ? <div className="p-12 text-center text-slate-500">Chargement des inventaires…</div> : snapshots.length === 0 ? <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center"><Package className="mx-auto mb-3 text-slate-400" size={34}/><p className="font-semibold text-slate-700">Aucun inventaire enregistré pour cette date</p><p className="text-sm text-slate-500 mt-1">Les inventaires automatiques apparaîtront ici après leur génération.</p></div> : snapshots.map(snapshot => <section key={snapshot.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap justify-between items-center gap-3"><div className="flex items-center gap-3"><div className="p-2 rounded-xl bg-slate-100"><Package size={20}/></div><div><h2 className="font-bold text-slate-800">{snapshot.type === 'opening' ? 'Stock avant opérations — ouverture' : 'Stock restant — clôture'}</h2><p className="text-xs text-slate-500 flex items-center gap-1"><Clock size={12}/>{new Date(snapshot.captured_at).toLocaleString('fr-FR')} ({snapshot.timezone})</p></div></div><div className="text-right text-sm"><p><strong>{snapshot.product_count}</strong> produits</p><p className="text-slate-500">Quantité totale : {snapshot.total_quantity.toLocaleString('fr-FR')}</p></div></div>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="text-left p-3">Produit</th><th className="text-left p-3">Code</th><th className="text-right p-3">Quantité en stock</th><th className="text-right p-3">Prix d'achat</th><th className="text-right p-3">Prix de vente</th><th className="text-left p-3">Devise</th></tr></thead><tbody>{snapshot.products.map(product => <tr key={product.product_id} className="border-t border-slate-100"><td className="p-3 font-medium">{product.name}</td><td className="p-3">{product.code || '—'}</td><td className="p-3 text-right tabular-nums">{product.quantity.toLocaleString('fr-FR')}</td><td className="p-3 text-right tabular-nums">{product.purchase_price.toLocaleString('fr-FR')}</td><td className="p-3 text-right tabular-nums">{product.selling_price.toLocaleString('fr-FR')}</td><td className="p-3">{product.currency || '—'}</td></tr>)}</tbody></table></div>
      </section>)}
    </div>}
  </div>;
}
