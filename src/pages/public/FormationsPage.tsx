import { Link } from 'react-router-dom';
import PublicShell from './PublicShell';
import ServiceCard from './ServiceCard';
import { TXT, tr, useLang } from './i18n';

export default function FormationsPage() {
  const [lang] = useLang();
  const s = TXT.services;

  return (
    <PublicShell>
      <section className="bg-linear-to-b from-blue-50 to-white py-16 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 text-center">
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-slate-900">{tr(s.trainingTitle, lang)}</h1>
          <p className="mt-5 text-lg text-slate-600 max-w-2xl mx-auto">{tr(s.trainingSub, lang)}</p>
        </div>
      </section>

      <section className="pb-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 grid gap-6 md:grid-cols-2">
          {s.training.map((it) => (
            <ServiceCard key={it.k} k={it.k} title={tr(it.title, lang)} desc={tr(it.desc, lang)} points={it.points.map((p) => tr(p, lang))} />
          ))}
        </div>
      </section>

      <section className="pb-20 px-4">
        <div className="max-w-4xl mx-auto rounded-[2rem] bg-slate-900 px-8 py-12 text-center text-white">
          <h2 className="text-3xl font-black tracking-tight">{tr(TXT.home.ctaTitle, lang)}</h2>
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
