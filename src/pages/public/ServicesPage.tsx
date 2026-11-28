import type { ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { Code2, Workflow, BrainCircuit, Languages, Server, Check } from 'lucide-react';
import PublicShell from './PublicShell';
import { TXT, tr, useLang } from './i18n';

const ICONS: Record<string, ComponentType<{ size?: number; className?: string }>> = {
  dev: Code2,
  auto: Workflow,
  ai: BrainCircuit,
  lang: Languages,
  host: Server,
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

      <section className="pb-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 grid gap-6 md:grid-cols-2">
          {s.items.map((it, idx) => {
            const Icon = ICONS[it.k];
            const wide = idx === s.items.length - 1 && s.items.length % 2 === 1;
            return (
              <article
                key={it.k}
                className={`rounded-3xl border border-slate-100 bg-white p-8 shadow-sm hover:shadow-xl hover:shadow-blue-50 hover:border-blue-100 transition-all ${
                  wide ? 'md:col-span-2' : ''
                }`}
              >
                <div className="h-14 w-14 rounded-2xl bg-linear-to-br from-blue-500 to-blue-700 text-white flex items-center justify-center shadow-lg shadow-blue-100">
                  <Icon size={26} />
                </div>
                <h2 className="mt-6 text-xl font-bold text-slate-900">{tr(it.title, lang)}</h2>
                <p className="mt-2 text-slate-600 leading-relaxed">{tr(it.desc, lang)}</p>
                <ul className={`mt-5 gap-x-6 gap-y-2 ${wide ? 'grid sm:grid-cols-3' : 'space-y-2'}`}>
                  {it.points.map((p, i) => (
                    <li key={i} className="flex items-center gap-2 text-sm font-medium text-slate-700">
                      <span className="h-5 w-5 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                        <Check size={12} strokeWidth={3} />
                      </span>
                      {tr(p, lang)}
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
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
