import { Link } from 'react-router-dom';
import { ArrowRight, GraduationCap } from 'lucide-react';
import PublicShell from './PublicShell';
import ServiceCard from './ServiceCard';
import { TXT, tr, useLang } from './i18n';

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

      <section className="pb-16 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <div className="grid gap-6 md:grid-cols-2">
            {s.items.map((it) => (
              <ServiceCard key={it.k} k={it.k} title={tr(it.title, lang)} desc={tr(it.desc, lang)} points={it.points.map((p) => tr(p, lang))} />
            ))}

            {/* Formations : ouvre la page dédiée */}
            <Link
              to="/formations"
              className="group md:col-span-2 flex flex-col sm:flex-row sm:items-center gap-6 rounded-3xl bg-linear-to-br from-blue-600 to-blue-800 p-8 text-white shadow-xl shadow-blue-100 hover:-translate-y-0.5 transition-all"
            >
              <span className="h-14 w-14 shrink-0 rounded-2xl bg-white/15 flex items-center justify-center">
                <GraduationCap size={28} />
              </span>
              <span className="flex-1">
                <span className="block text-xl font-bold">{tr(TXT.nav.training, lang)}</span>
                <span className="mt-1 block text-blue-100 leading-relaxed">{tr(s.trainingCardDesc, lang)}</span>
              </span>
              <span className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-bold text-blue-700 group-hover:bg-blue-50">
                {tr(s.trainingCardCta, lang)} <ArrowRight size={18} />
              </span>
            </Link>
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
