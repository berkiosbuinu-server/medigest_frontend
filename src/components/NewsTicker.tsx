import { Megaphone } from 'lucide-react';
import { TXT, tr, useLang } from '@/pages/public/i18n';

/**
 * Bande d'information défilante.
 * Les messages se modifient dans TXT.news.items (src/pages/public/i18n.ts).
 * Utilisée sur les pages publiques et au-dessus du tableau de bord.
 */
export default function NewsTicker() {
  const [lang] = useLang();
  const items = TXT.news.items.map((n) => tr(n, lang));

  // Contenu dupliqué pour une boucle sans coupure (animation de -50 %)
  const track = [...items, ...items, ...items, ...items];

  return (
    <div
      className="news-ticker relative flex items-stretch bg-linear-to-r from-blue-700 to-blue-600 text-white text-sm overflow-hidden"
      role="region"
      aria-label={tr(TXT.news.label, lang)}
    >
      <div className="z-10 flex shrink-0 items-center gap-2 bg-blue-900 px-3 sm:px-4 py-2 font-bold uppercase tracking-wider text-xs shadow-[4px_0_8px_rgba(0,0,0,0.15)]">
        <Megaphone size={14} aria-hidden />
        <span>{tr(TXT.news.label, lang)}</span>
      </div>
      <div className="relative flex-1 overflow-hidden py-2">
        <div className="news-ticker-track flex w-max items-center">
          {track.map((text, i) => (
            <span key={i} className="flex items-center whitespace-nowrap px-8 font-medium" aria-hidden={i >= items.length}>
              {text}
              <span className="ml-16 h-1.5 w-1.5 rounded-full bg-white/60" aria-hidden />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
