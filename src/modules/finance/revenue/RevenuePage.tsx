// Page /finance — Chiffres d'affaires
// chiffre d'affaires = prix de vente × quantité ; valeur du stock = prix d'achat × quantité
// La page s'affiche immédiatement (squelettes), puis les données se chargent.
import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend,
} from 'recharts';
import {
  ArrowDownRight, ArrowUpRight, Minus, RefreshCw, TrendingUp, Trophy, Wallet, Layers, Users, Building2, Boxes,
} from 'lucide-react';
import api from '@/api/client';

type Trend = 'up' | 'down' | 'flat' | null | undefined;

const MOVEMENT_LABELS: Record<string, string> = {
  sale: 'Ventes', purchase: 'Achats / réceptions', return: 'Retours', adjustment: 'Ajustements',
  transfer_in: 'Transferts reçus', transfer_out: 'Transferts envoyés', expiry: 'Péremptions',
  correction: 'Corrections', initial: 'Stock initial',
};

const todayStr = () => new Date().toISOString().slice(0, 10);

const Skeleton = ({ h = 'h-24' }: { h?: string }) => (
  <div className={`${h} animate-pulse rounded-2xl bg-slate-100`} />
);

const TrendBadge = ({ trend, text }: { trend: Trend; text?: string }) => {
  if (!trend) return <span className="text-slate-300">—</span>;
  const cls = trend === 'up' ? 'text-emerald-600 bg-emerald-50' : trend === 'down' ? 'text-red-600 bg-red-50' : 'text-slate-500 bg-slate-100';
  const Icon = trend === 'up' ? ArrowUpRight : trend === 'down' ? ArrowDownRight : Minus;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${cls}`}>
      <Icon size={14} /> {text ?? (trend === 'up' ? 'Progression' : trend === 'down' ? 'Régression' : 'Stable')}
    </span>
  );
};

const Section: React.FC<{ title: string; icon?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }> = ({
  title, icon, right, children,
}) => (
  <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-lg font-black text-slate-800">{icon}{title}</h2>
      {right}
    </div>
    {children}
  </section>
);

export default function RevenuePage() {
  const [date, setDate] = useState(todayStr());
  const [currency, setCurrency] = useState('FC');
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['revenue-analysis', date, currency, branchId],
    queryFn: async () =>
      (await api.get('/revenue/analysis', { params: { date, currency, ...(branchId ? { branch_id: branchId } : {}) } })).data,
    staleTime: 60_000,
  });

  // La liste des branches est conservée même quand on filtre sur une seule
  useEffect(() => {
    if (data?.branches?.length) setBranches(data.branches);
  }, [data]);

  const fmt = (v: number | null | undefined) =>
    v == null ? '—' : `${Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${currency}`;
  const pct = (v: number | null | undefined) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v.toLocaleString('fr-FR')} %`);

  const kpis = [
    { label: 'Aujourd’hui (jour choisi)', value: data?.daily?.revenue, sub: data?.daily?.trend, delta: data?.daily?.delta },
    { label: 'Cette semaine (lun → dim)', value: data?.weekly?.revenue, sub: data?.weekly?.trend, delta: data?.weekly?.delta },
    { label: 'Ce mois', value: data?.monthly?.revenue, sub: data?.monthly?.trend, delta: data?.monthly?.delta },
    { label: 'Cette année', value: data?.yearly?.revenue, sub: null, delta: null },
  ];

  const stock: any[] = data?.stock_value || [];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-800">Chiffres d’affaires</h1>
          <p className="text-sm text-slate-500">Chiffre d’affaires = prix de vente × quantité</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)}
                 className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          {branches.length > 1 && (
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
              <option value="">Toutes les branches</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <div className="flex rounded-xl border border-slate-200 bg-white p-1">
            {['FC', 'USD'].map((c) => (
              <button key={c} onClick={() => setCurrency(c)}
                      className={`rounded-lg px-3 py-1 text-xs font-bold ${currency === c ? 'bg-blue-600 text-white' : 'text-slate-500'}`}>
                {c}
              </button>
            ))}
          </div>
          <button onClick={() => refetch()} className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:text-blue-600" title="Actualiser">
            <RefreshCw size={16} className={isFetching ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {isError && (
        <div className="rounded-2xl bg-red-50 p-4 text-sm text-red-600">
          Impossible de charger les chiffres d’affaires. <button className="underline" onClick={() => refetch()}>Réessayer</button>
        </div>
      )}

      {/* ---------- Cartes ---------- */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold uppercase text-slate-400">{k.label}</p>
            {isLoading ? <Skeleton h="h-10" /> : (
              <>
                <p className="mt-2 text-2xl font-black text-slate-800">{fmt(k.value)}</p>
                {k.sub ? <div className="mt-2"><TrendBadge trend={k.sub} text={`${k.delta > 0 ? '+' : ''}${Number(k.delta).toLocaleString('fr-FR')} vs période précédente`} /></div> : null}
              </>
            )}
          </div>
        ))}
      </div>

      {/* ---------- Journalier ---------- */}
      <Section title="Journalier" icon={<TrendingUp size={20} />}
               right={data && <span className="text-sm text-slate-500">Bénéfice du jour : <b>{fmt(data.daily.profit)}</b> · {data.daily.sales_count} vente(s) · {data.daily.quantity} article(s)</span>}>
        {isLoading ? <Skeleton h="h-56" /> : (
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={data.daily.hourly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="hour" tickFormatter={(h) => `${h}h`} />
                <YAxis width={70} />
                <Tooltip formatter={(v: any) => fmt(Number(v))} labelFormatter={(h) => `${h}h`} />
                <Bar dataKey="revenue" name="Chiffre d’affaires" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Section>

      {/* ---------- Hebdomadaire ---------- */}
      <Section title="Hebdomadaire (lundi → dimanche)"
               right={data && <span className="text-sm text-slate-500">{data.weekly.start} → {data.weekly.end}</span>}>
        {isLoading ? <Skeleton h="h-56" /> : (
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={data.weekly.days}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" />
                <YAxis width={70} />
                <Tooltip formatter={(v: any) => fmt(Number(v))} />
                <Legend />
                <Bar dataKey="revenue" name="Chiffre d’affaires" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" name="Bénéfice" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Section>

      {/* ---------- Mensuel + avancement ---------- */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title={`Mensuel — ${data?.monthly?.label ?? ''}`}>
          {isLoading ? <Skeleton h="h-56" /> : (
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={data.monthly.weeks}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" />
                  <YAxis width={70} />
                  <Tooltip formatter={(v: any) => fmt(Number(v))} />
                  <Legend />
                  <Bar dataKey="revenue" name="Chiffre d’affaires" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="profit" name="Bénéfice" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Section>
        <Section title="Avancement du chiffre d’affaires (cumulé)">
          {isLoading ? <Skeleton h="h-56" /> : (
            <div className="h-56">
              <ResponsiveContainer>
                <LineChart data={data.progress}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" />
                  <YAxis width={70} />
                  <Tooltip formatter={(v: any) => fmt(Number(v))} labelFormatter={(d) => `Jour ${d}`} />
                  <Legend />
                  <Line type="monotone" dataKey="cumulative" name="Ce mois" stroke="#2563eb" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="previous_cumulative" name="Mois précédent" stroke="#94a3b8" strokeDasharray="4 4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Section>
      </div>

      {/* ---------- Annuel ---------- */}
      <Section title={`Annuel — janvier à décembre ${data?.yearly?.year ?? ''}`}>
        {isLoading ? <Skeleton h="h-64" /> : (
          <>
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={data.yearly.months}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tickFormatter={(l: string) => l.slice(0, 3)} />
                  <YAxis width={70} />
                  <Tooltip formatter={(v: any) => fmt(Number(v))} />
                  <Legend />
                  <Bar dataKey="revenue" name="Chiffre d’affaires" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="profit" name="Bénéfice" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-3 text-sm text-slate-500">Total année : <b>{fmt(data.yearly.revenue)}</b> · Bénéfice : <b>{fmt(data.yearly.profit)}</b></p>
          </>
        )}
      </Section>

      {/* ---------- Mouvements de stock ---------- */}
      <Section title="Avancement par mouvement de stock (ce mois)" icon={<Boxes size={20} />}>
        {isLoading ? <Skeleton h="h-40" /> : data.movements.length === 0 ? (
          <p className="text-sm text-slate-400">Aucun mouvement de stock ce mois.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500"><tr>
                <th className="p-2">Mouvement</th><th className="p-2">Opérations</th><th className="p-2">Quantité</th>
                <th className="p-2">Valeur (prix de vente)</th><th className="p-2">Valeur (prix d’achat)</th><th className="p-2">Part</th>
              </tr></thead>
              <tbody>
                {data.movements.map((m: any) => (
                  <tr key={m.type} className="border-t border-slate-100">
                    <td className="p-2 font-semibold">{MOVEMENT_LABELS[m.type] || m.type}</td>
                    <td className="p-2">{m.count}</td><td className="p-2">{m.quantity}</td>
                    <td className="p-2 font-bold">{fmt(m.value_selling)}</td><td className="p-2">{fmt(m.value_purchase)}</td>
                    <td className="p-2"><div className="h-2 w-24 rounded bg-slate-100"><div className="h-2 rounded bg-blue-500" style={{ width: `${Math.min(m.share_pct, 100)}%` }} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* ---------- Catégories ---------- */}
      <Section title="Chiffre d’affaires par catégorie (ce mois)" icon={<Layers size={20} />}>
        {isLoading ? <Skeleton h="h-40" /> : data.by_category.length === 0 ? (
          <p className="text-sm text-slate-400">Aucune vente ce mois.</p>
        ) : (
          <div className="space-y-3">
            {data.by_category.map((c: any) => (
              <div key={c.category}>
                <div className="flex justify-between text-sm"><span className="font-semibold">{c.category}</span>
                  <span>{fmt(c.revenue)} <span className="text-slate-400">· bénéfice {fmt(c.profit)} · {c.share_pct} %</span></span></div>
                <div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-blue-500" style={{ width: `${Math.min(c.share_pct, 100)}%` }} /></div>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* ---------- Branches & utilisateurs ---------- */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="Par branche (ce mois)" icon={<Building2 size={20} />}>
          {isLoading ? <Skeleton h="h-32" /> : (
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500"><tr><th className="p-2">Branche</th><th className="p-2">Ventes</th><th className="p-2">CA</th><th className="p-2">Bénéfice</th></tr></thead>
              <tbody>{data.by_branch.map((b: any) => (
                <tr key={b.branch_id || b.branch} className="border-t border-slate-100">
                  <td className="p-2 font-semibold">{b.branch}</td><td className="p-2">{b.sales_count}</td>
                  <td className="p-2 font-bold">{fmt(b.revenue)}</td><td className="p-2">{fmt(b.profit)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Section>
        <Section title="Par utilisateur (ce mois)" icon={<Users size={20} />}>
          {isLoading ? <Skeleton h="h-32" /> : (
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500"><tr><th className="p-2">Utilisateur</th><th className="p-2">Ventes</th><th className="p-2">CA</th><th className="p-2">Bénéfice</th></tr></thead>
              <tbody>{data.by_user.map((u: any) => (
                <tr key={u.user_id || u.user} className="border-t border-slate-100">
                  <td className="p-2 font-semibold">{u.user}</td><td className="p-2">{u.sales_count}</td>
                  <td className="p-2 font-bold">{fmt(u.revenue)}</td><td className="p-2">{fmt(u.profit)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Section>
      </div>

      <Section title="Qui performe le plus ce mois ?" icon={<Trophy size={20} />}>
        {isLoading ? <Skeleton h="h-20" /> : !data.top_users?.most_revenue ? (
          <p className="text-sm text-slate-400">Pas encore de ventes ce mois.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              { t: 'Le plus de ventes', u: data.top_users.most_sales, v: `${data.top_users.most_sales?.sales_count} vente(s)` },
              { t: 'Le plus de chiffre d’affaires', u: data.top_users.most_revenue, v: fmt(data.top_users.most_revenue?.revenue) },
              { t: 'Le plus de bénéfices', u: data.top_users.most_profit, v: fmt(data.top_users.most_profit?.profit) },
            ].map((x) => (
              <div key={x.t} className="rounded-2xl bg-amber-50 p-4">
                <p className="text-xs font-bold uppercase text-amber-600">{x.t}</p>
                <p className="mt-1 text-lg font-black text-slate-800">{x.u?.user}</p>
                <p className="text-sm text-slate-600">{x.v}</p>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* ---------- Valeur du stock ---------- */}
      <Section title={`Valeur du stock (prix d’achat × quantité) — ${data?.yearly?.year ?? ''}`} icon={<Wallet size={20} />}>
        {isLoading ? <Skeleton h="h-64" /> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-slate-500"><tr>
                  <th className="p-2">Mois</th><th className="p-2">Valeur du stock</th><th className="p-2">Variation</th>
                  <th className="p-2">Achats du mois</th><th className="p-2">CA du mois</th><th className="p-2">Bénéfice</th><th className="p-2">Tendance</th><th className="p-2">Source</th>
                </tr></thead>
                <tbody>
                  {stock.map((m) => (
                    <tr key={m.month} className="border-t border-slate-100">
                      <td className="p-2 font-semibold">{m.label}</td>
                      <td className="p-2 font-bold">{m.future ? '—' : fmt(m.stock_value)}</td>
                      <td className="p-2">{m.future || m.delta == null ? '—' : `${m.delta > 0 ? '+' : ''}${Number(m.delta).toLocaleString('fr-FR')} (${pct(m.delta_pct)})`}</td>
                      <td className="p-2">{m.future ? '—' : fmt(m.purchases_value)}</td>
                      <td className="p-2">{m.future ? '—' : fmt(m.revenue)}</td>
                      <td className="p-2">{m.future ? '—' : fmt(m.profit)}</td>
                      <td className="p-2">{m.future ? '—' : <TrendBadge trend={m.trend} />}</td>
                      <td className="p-2 text-xs">{m.future ? '—' : m.source === 'exact' ? '✔ Inventaire exact' : m.source === 'mixte' ? 'Mixte' : 'Reconstitué'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 space-y-2">
              {stock.filter((m) => !m.future && m.stock_value != null).map((m) => (
                <p key={m.month} className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                  En <b>{m.label}</b>, votre capital en stock était de <b>{fmt(m.stock_value)}</b>. Ce mois vous avez vendu pour{' '}
                  <b>{fmt(m.revenue)}</b> (bénéfice <b>{fmt(m.profit)}</b>)
                  {m.delta == null ? '.' : m.trend === 'up'
                    ? <> — le stock <b className="text-emerald-600">progresse</b> de {fmt(m.delta)} ({pct(m.delta_pct)}).</>
                    : m.trend === 'down'
                      ? <> — le stock <b className="text-red-600">régresse</b> de {fmt(Math.abs(m.delta))} ({pct(m.delta_pct)}).</>
                      : <> — le stock est stable.</>}
                </p>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-400">
              « Inventaire exact » : valeur du dernier inventaire automatique du mois (ou stock réel pour le mois en cours).
              « Reconstitué » : pas d’inventaire ce mois-là, valeur estimée à partir des mouvements de stock, au prix d’achat actuel.
            </p>
          </>
        )}
      </Section>
    </div>
  );
}
