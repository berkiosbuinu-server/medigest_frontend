import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import PublicShell from './PublicShell';
import { TXT, tr, useLang } from './i18n';

export default function PricingPublicPage() {
  const [lang] = useLang();
  const [isAnnual, setIsAnnual] = useState(true);
  const p = TXT.pricing;

  // Même logique que le module d'abonnement : -20 % en annuel
  const price = (monthly: number) => (isAnnual ? Math.round(monthly * 12 * 0.8) : monthly);

  return (
    <PublicShell>
      <section className="bg-linear-to-b from-blue-50 to-white pt-16 pb-6 sm:pt-20">
        <div className="max-w-6xl mx-auto px-4 text-center">
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-slate-900">{tr(p.title, lang)}</h1>
          <p className="mt-5 text-lg text-slate-600 max-w-2xl mx-auto">{tr(p.sub, lang)}</p>

          <div className="mt-8 flex items-center justify-center gap-4">
            <span className={`text-sm font-bold ${!isAnnual ? 'text-blue-600' : 'text-slate-400'}`}>{tr(p.monthly, lang)}</span>
            <button
              type="button"
              role="switch"
              aria-checked={isAnnual}
              onClick={() => setIsAnnual((v) => !v)}
              className="w-14 h-7 bg-blue-600 rounded-full relative p-1 transition-colors"
            >
              <span
                className={`block w-5 h-5 bg-white rounded-full shadow transition-transform ${isAnnual ? 'translate-x-7' : 'translate-x-0'}`}
              />
            </button>
            <span className={`text-sm font-bold ${isAnnual ? 'text-blue-600' : 'text-slate-400'}`}>
              {tr(p.annual, lang)}
              <span className="ml-2 bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full text-[10px] uppercase">-20%</span>
            </span>
          </div>
        </div>
      </section>

      <section className="py-12 bg-white">
        <div className="max-w-6xl mx-auto px-4 grid gap-8 md:grid-cols-3 items-stretch">
          {p.plans.map((plan) => (
            <div
              key={plan.k}
              className={`relative flex flex-col rounded-3xl bg-white p-8 border-2 transition-all ${
                plan.popular ? 'border-blue-500 shadow-2xl shadow-blue-100 md:-translate-y-2' : 'border-slate-100 shadow-sm'
              }`}
            >
              {plan.popular && (
                <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-blue-600 px-4 py-1 text-xs font-bold text-white shadow">
                  {tr(p.popular, lang)}
                </span>
              )}
              <h3 className="text-xl font-extrabold text-slate-900">{plan.name}</h3>
              <p className="mt-1 text-sm text-slate-500 min-h-10">{tr(plan.desc, lang)}</p>

              <div className="mt-6 flex items-baseline gap-1">
                <span className="text-5xl font-black text-slate-900">{price(plan.price)}€</span>
                <span className="text-sm font-semibold text-slate-400">{tr(isAnnual ? p.perYear : p.perMonth, lang)}</span>
              </div>
              <p className="mt-2 inline-block self-start rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                {tr(plan.limit, lang)}
              </p>

              <ul className="mt-6 space-y-3 flex-1">
                {plan.features.map((f, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm text-slate-700">
                    <span className="mt-0.5 h-5 w-5 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                      <Check size={12} strokeWidth={3} />
                    </span>
                    {tr(f, lang)}
                  </li>
                ))}
              </ul>

              <Link
                to="/register"
                className={`mt-8 block text-center rounded-2xl py-3.5 font-bold transition-colors ${
                  plan.popular
                    ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-lg shadow-blue-200'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {tr(p.choose, lang)}
              </Link>
            </div>
          ))}
        </div>
        <p className="mt-8 text-center text-xs text-slate-400 px-4">{tr(p.note, lang)}</p>
      </section>

      <section className="py-16 bg-slate-50">
        <div className="max-w-3xl mx-auto px-4">
          <h2 className="text-center text-2xl sm:text-3xl font-black tracking-tight text-slate-900">{tr(p.faqTitle, lang)}</h2>
          <div className="mt-8 space-y-3">
            {p.faq.map((item, i) => (
              <details key={i} className="group rounded-2xl bg-white border border-slate-100 px-6 py-4 open:shadow-md">
                <summary className="cursor-pointer list-none font-bold text-slate-900 flex items-center justify-between">
                  {tr(item.q, lang)}
                  <span className="ml-4 text-blue-600 transition-transform group-open:rotate-45 text-xl leading-none">+</span>
                </summary>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">{tr(item.a, lang)}</p>
              </details>
            ))}
          </div>
          <div className="mt-10 flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/register" className="px-8 py-3.5 rounded-2xl bg-blue-600 text-white font-bold text-center hover:bg-blue-700">
              {tr(TXT.nav.signup, lang)}
            </Link>
            <Link to="/login" className="px-8 py-3.5 rounded-2xl border-2 border-slate-200 text-slate-700 font-bold text-center hover:bg-white">
              {tr(TXT.nav.login, lang)}
            </Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
