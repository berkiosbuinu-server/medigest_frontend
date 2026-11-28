import type { ComponentType } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ShoppingCart,
  PackageSearch,
  Wallet,
  Building2,
  WifiOff,
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
  CalendarClock,
  Sparkles,
} from 'lucide-react';
import PublicShell from './PublicShell';
import { TXT, tr, useLang } from './i18n';

const ICONS: Record<string, ComponentType<{ size?: number; className?: string }>> = {
  pos: ShoppingCart,
  stock: PackageSearch,
  finance: Wallet,
  multi: Building2,
  offline: WifiOff,
  security: ShieldCheck,
};

export default function HomePage() {
  const [lang] = useLang();
  const h = TXT.home;

  return (
    <PublicShell>
      {/* HERO */}
      <section className="relative overflow-hidden bg-linear-to-b from-blue-50 via-white to-white">
        <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-blue-200/40 blur-3xl" aria-hidden />
        <div className="absolute top-40 -left-32 h-72 w-72 rounded-full bg-sky-200/40 blur-3xl" aria-hidden />

        <div className="relative max-w-6xl mx-auto px-4 pt-16 pb-20 lg:pt-24 grid lg:grid-cols-2 gap-14 items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white border border-blue-100 px-3.5 py-1.5 text-xs font-bold text-blue-700 shadow-sm">
              <Sparkles size={14} /> {tr(h.badge, lang)}
            </span>
            <h1 className="mt-6 text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-900 leading-[1.05]">
              {tr(h.title1, lang)}{' '}
              <span className="text-transparent bg-clip-text bg-linear-to-r from-blue-600 to-sky-500">{tr(h.title2, lang)}</span>
            </h1>
            <p className="mt-6 text-lg text-slate-600 max-w-xl leading-relaxed">{tr(h.sub, lang)}</p>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 px-7 py-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-lg shadow-blue-200 transition-all hover:-translate-y-0.5"
              >
                {tr(h.ctaPrimary, lang)} <ArrowRight size={18} />
              </Link>
              <Link
                to="/tarifs"
                className="inline-flex items-center justify-center px-7 py-4 rounded-2xl bg-white border-2 border-slate-200 hover:border-slate-300 text-slate-700 font-bold transition-colors"
              >
                {tr(h.ctaSecondary, lang)}
              </Link>
            </div>
            <p className="mt-4 text-sm text-slate-500">
              {tr(h.note, lang)} ·{' '}
              <Link to="/login" className="font-semibold text-blue-600 hover:underline">
                {tr(TXT.nav.login, lang)}
              </Link>
            </p>
          </div>

          {/* Aperçu produit (maquette décorative) */}
          <div className="relative" aria-hidden>
            <div className="rounded-3xl bg-white border border-slate-100 shadow-2xl shadow-blue-100 p-5">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{tr(h.statsLabel, lang)}</span>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" /> Live
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-blue-50 p-4">
                  <ShoppingCart size={18} className="text-blue-600" />
                  <p className="mt-3 text-2xl font-black text-slate-900">1 248</p>
                  <p className="text-xs text-slate-500 font-medium">{tr(h.kpi1, lang)}</p>
                </div>
                <div className="rounded-2xl bg-emerald-50 p-4">
                  <TrendingUp size={18} className="text-emerald-600" />
                  <p className="mt-3 text-2xl font-black text-slate-900">+312</p>
                  <p className="text-xs text-slate-500 font-medium">{tr(h.kpi2, lang)}</p>
                </div>
                <div className="rounded-2xl bg-amber-50 p-4">
                  <AlertTriangle size={18} className="text-amber-600" />
                  <p className="mt-3 text-2xl font-black text-slate-900">7</p>
                  <p className="text-xs text-slate-500 font-medium">{tr(h.kpi3, lang)}</p>
                </div>
                <div className="rounded-2xl bg-rose-50 p-4">
                  <CalendarClock size={18} className="text-rose-600" />
                  <p className="mt-3 text-2xl font-black text-slate-900">12</p>
                  <p className="text-xs text-slate-500 font-medium">{tr(h.kpi4, lang)}</p>
                </div>
              </div>
              <div className="mt-4 rounded-2xl bg-slate-50 p-4">
                <div className="flex items-end gap-2 h-20">
                  {[35, 55, 40, 70, 52, 85, 66, 92].map((v, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-t-md bg-linear-to-t from-blue-600 to-sky-400"
                      style={{ height: `${v}%` }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FONCTIONNALITÉS */}
      <section className="py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900">{tr(h.featTitle, lang)}</h2>
            <p className="mt-4 text-slate-600">{tr(h.featSub, lang)}</p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {h.features.map((f) => {
              const Icon = ICONS[f.k];
              return (
                <div
                  key={f.k}
                  className="group rounded-3xl border border-slate-100 bg-white p-7 shadow-sm hover:shadow-xl hover:shadow-blue-50 hover:border-blue-100 transition-all"
                >
                  <div className="h-12 w-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-colors">
                    <Icon size={22} />
                  </div>
                  <h3 className="mt-5 text-lg font-bold text-slate-900">{tr(f.title, lang)}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{tr(f.desc, lang)}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ÉTAPES */}
      <section className="py-20 bg-slate-50">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-center text-3xl sm:text-4xl font-black tracking-tight text-slate-900">{tr(h.stepsTitle, lang)}</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {h.steps.map((s, i) => (
              <div key={i} className="relative rounded-3xl bg-white p-7 border border-slate-100">
                <span className="text-5xl font-black text-blue-100">0{i + 1}</span>
                <h3 className="mt-2 text-lg font-bold text-slate-900">{tr(s.title, lang)}</h3>
                <p className="mt-1 text-sm text-slate-600">{tr(s.desc, lang)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA FINAL */}
      <section className="py-20 px-4">
        <div className="max-w-4xl mx-auto rounded-[2rem] bg-linear-to-br from-blue-600 to-blue-800 px-8 py-14 text-center text-white shadow-2xl shadow-blue-200">
          <h2 className="text-3xl sm:text-4xl font-black tracking-tight">{tr(h.ctaTitle, lang)}</h2>
          <p className="mt-4 text-blue-100 max-w-xl mx-auto">{tr(h.ctaSub, lang)}</p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/register" className="px-8 py-4 rounded-2xl bg-white text-blue-700 font-bold hover:bg-blue-50 transition-colors">
              {tr(TXT.nav.signup, lang)}
            </Link>
            <Link to="/login" className="px-8 py-4 rounded-2xl border-2 border-white/40 text-white font-bold hover:bg-white/10 transition-colors">
              {tr(TXT.nav.login, lang)}
            </Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
