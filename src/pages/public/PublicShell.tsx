import { useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X, Pill, Globe } from 'lucide-react';
import NewsTicker from '@/components/NewsTicker';
import { LANGS, TXT, tr, useLang } from './i18n';

/** Navigation + pied de page communs aux pages publiques (accueil, services, tarifs). */
export default function PublicShell({ children }: { children: ReactNode }) {
  const [lang, setLang] = useLang();
  const [open, setOpen] = useState(false);

  const links = [
    { to: '/', label: tr(TXT.nav.home, lang), end: true },
    { to: '/services', label: tr(TXT.nav.services, lang) },
    { to: '/formations', label: tr(TXT.nav.training, lang) },
    { to: '/tarifs', label: tr(TXT.nav.pricing, lang) },
  ];

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
      isActive ? 'text-blue-700 bg-blue-50' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
    }`;

  const LangSwitch = () => (
    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Language">
      <Globe size={14} className="mx-1.5 text-slate-400" aria-hidden />
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          onClick={() => setLang(l.code)}
          aria-pressed={lang === l.code}
          className={`px-2 py-1 rounded-md text-xs font-bold transition-colors ${
            lang === l.code ? 'bg-blue-600 text-white' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-slate-800 flex flex-col">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-100">
        <NewsTicker />
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <span className="h-9 w-9 rounded-xl bg-linear-to-br from-blue-500 to-blue-700 flex items-center justify-center text-white shadow-md shadow-blue-200">
              <Pill size={18} />
            </span>
            <span className="font-extrabold text-lg tracking-tight text-slate-900">
              Medigest<span className="text-blue-600">Pro</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={linkCls}>
                {l.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <LangSwitch />
            <Link to="/login" className="px-4 py-2 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-100 transition-colors">
              {tr(TXT.nav.login, lang)}
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-200 transition-colors"
            >
              {tr(TXT.nav.signup, lang)}
            </Link>
          </div>

          <button
            type="button"
            className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
            onClick={() => setOpen((v) => !v)}
            aria-label={tr(TXT.nav.menu, lang)}
            aria-expanded={open}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>

        {open && (
          <div className="md:hidden border-t border-slate-100 bg-white px-4 py-4 space-y-2">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={linkCls} onClick={() => setOpen(false)}>
                {l.label}
              </NavLink>
            ))}
            <div className="pt-2 flex flex-col gap-2">
              <LangSwitch />
              <Link
                to="/login"
                onClick={() => setOpen(false)}
                className="w-full text-center px-4 py-3 rounded-xl text-sm font-bold text-slate-700 border border-slate-200"
              >
                {tr(TXT.nav.login, lang)}
              </Link>
              <Link
                to="/register"
                onClick={() => setOpen(false)}
                className="w-full text-center px-4 py-3 rounded-xl text-sm font-bold text-white bg-blue-600"
              >
                {tr(TXT.nav.signup, lang)}
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-slate-900 text-slate-300">
        <div className="max-w-6xl mx-auto px-4 py-12 grid gap-8 md:grid-cols-3">
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              <span className="h-9 w-9 rounded-xl bg-blue-600 flex items-center justify-center text-white">
                <Pill size={18} />
              </span>
              <span className="font-extrabold text-lg text-white">MedigestPro</span>
            </div>
            <p className="text-sm text-slate-400 max-w-xs">{tr(TXT.footer.tagline, lang)}</p>
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">{tr(TXT.footer.product, lang)}</h4>
            <ul className="space-y-2 text-sm">
              {links.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="hover:text-white">{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">{tr(TXT.footer.account, lang)}</h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/login" className="hover:text-white">{tr(TXT.nav.login, lang)}</Link></li>
              <li><Link to="/register" className="hover:text-white">{tr(TXT.nav.signup, lang)}</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-800 py-5 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} MedigestPro. {tr(TXT.footer.rights, lang)}
        </div>
      </footer>
    </div>
  );
}
