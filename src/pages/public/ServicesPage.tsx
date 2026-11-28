import { Link } from 'react-router-dom';
import { Code2, Workflow, BrainCircuit, Languages, Server, Check, Laptop, Baby, Rocket, type LucideIcon } from 'lucide-react';
import PublicShell from './PublicShell';
import { TXT, tr, useLang } from './i18n';

const ICONS: Record<string, LucideIcon> = {
  dev: Code2,
  auto: Workflow,
  ai: BrainCircuit,
  host: Server,
  it: Laptop,
  lang: Languages,
  kids: Baby,
  entre: Rocket,
};

export default function ServicesPage() {
  const [lang] = useLang();
  const s = TXT.services;

  return (
    <PublicShell>
      <section className="bg-linear-to-b from-blue-50 to-white py-16 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 text-center">
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-slate-900">{tr(s.title, lang)}</h1>
          <p className="mt-5 text-lg text-slate-600 max-w-2xl mx-auto">{tr(s.sub, lang)}</p>
        </div>
      </section>

      {/* Solutions & hébergement */}
      <section className="pb-16 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="mb-6 text-2xl font-black tracking-tight text-slate-900">{tr(s.solutionsTitle, lang)}</h2>
          <div className="grid gap-6 md:grid-cols-2">
            {s.items.map((it) => (
              <ServiceCard key={it.k} k={it.k} title={tr(it.title, lang)} desc={tr(it.desc, lang)} points={it.points.map((p) => tr(p, lang))} />
            ))}
          </div>
        </div>
      </section>

      {/* Formations */}
      <section className="pb-20 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-2xl font-black tracking-tight text-slate-900">{tr(s.trainingTitle, lang)}</h2>
          <p className="mt-2 mb-6 text-slate-600">{tr(s.trainingSub, lang)}</p>
          <div className="grid gap-6 md:grid-cols-2">
            {s.training.map((it) => (
              <ServiceCard key={it.k} k={it.k} title={tr(it.title, lang)} desc={tr(it.desc, lang)} points={it.points.map((p) => tr(p, lang))} />
            ))}
          </div>
        </div>
      </section>

      <section className="pb-20 px-4">
        <div className="max-w-4xl mx-auto rounded-[2rem] bg-slate-900 px-8 py-12 text-center text-white">
          <h2 className="text-3xl font-black tracking-tight">{tr(s.ctaTitle, lang)}</h2>
          <p className="mt-3 text-slate-300 max-w-xl mx-auto">{tr(s.ctaSub, lang)}</p>
          <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/register" className="px-8 py-4 rounded-2xl bg-blue-600 hover:bg-blue-500 font-bold transition-colors">
              {tr(TXT.nav.signup, lang)}
            </Link>
            <Link to="/login" className="px-8 py-4 rounded-2xl border-2 border-white/30 font-bold hover:bg-white/10 transition-colors">
              {tr(TXT.nav.login, lang)}
            </Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}

function ServiceCard({ k, title, desc, points }: { k: string; title: string; desc: string; points: string[] }) {
  const Icon = ICONS[k];
  return (
    <article className="rounded-3xl border border-slate-100 bg-white p-8 shadow-sm hover:shadow-xl hover:shadow-blue-50 hover:border-blue-100 transition-all">
      <div className="h-14 w-14 rounded-2xl bg-linear-to-br from-blue-500 to-blue-700 text-white flex items-center justify-center shadow-lg shadow-blue-100">
        <Icon size={26} />
      </div>
      <h3 className="mt-6 text-xl font-bold text-slate-900">{title}</h3>
      <p className="mt-2 text-slate-600 leading-relaxed">{desc}</p>
      {points.length > 0 && (
        <ul className="mt-5 space-y-2">
          {points.map((p, i) => (
            <li key={i} className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <span className="h-5 w-5 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                <Check size={12} strokeWidth={3} />
              </span>
              {p}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
