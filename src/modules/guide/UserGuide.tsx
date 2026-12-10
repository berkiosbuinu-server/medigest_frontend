// modules/guide/UserGuide.tsx
// « Guide d'utilisation » : chaque guide est un fichier .md dans ./content/ (voir content/README.md).
// Les images sont dans ./content/images/ et référencées depuis le .md : ![légende](images/nom.png)
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Search } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { MarkdownView, parseFrontMatter, type GuideMeta } from './markdown';

const rawGuides = import.meta.glob('./content/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const imageUrls = import.meta.glob('./content/images/*.{png,jpg,jpeg,webp,gif,svg}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

interface Guide extends GuideMeta { slug: string; body: string }

const GUIDES: Guide[] = Object.entries(rawGuides)
  .filter(([path]) => !/README\.md$/i.test(path))
  .map(([path, raw]) => {
    const { meta, body } = parseFrontMatter(raw);
    const slug = path.replace(/^.*\//, '').replace(/\.md$/, '');
    return {
      slug,
      body,
      title: meta.title || slug,
      summary: meta.summary || '',
      order: Number(meta.order) || 999,
      category: meta.category || 'Général',
      roles: (meta.roles || '').split(',').map((r) => r.trim().toLowerCase()).filter(Boolean),
    };
  })
  .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'fr'));

const resolveImage = (src: string) => {
  const name = src.replace(/^\.?\/?(content\/)?/, '').replace(/^images\//, '');
  return imageUrls[`./content/images/${name}`];
};

export default function UserGuide() {
  const { user } = useAuthStore();
  const role = String(user?.role ?? '').toLowerCase();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');

  const visible = useMemo(() => GUIDES.filter((g) => !g.roles.length || g.roles.includes(role)), [role]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return visible;
    return visible.filter((g) => `${g.title} ${g.summary} ${g.body}`.toLowerCase().includes(q));
  }, [visible, query]);

  const selected = visible.find((g) => g.slug === params.get('guide')) ?? filtered[0] ?? visible[0];

  const select = (slug: string) => {
    const next = new URLSearchParams(params);
    next.set('guide', slug);
    setParams(next, { replace: true });
  };

  if (!visible.length) {
    return <p className="text-sm text-slate-500 py-8 text-center">Aucun guide disponible pour le moment.</p>;
  }

  return (
    <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
      <aside className="space-y-3">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher dans le guide"
            className="w-full h-10 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>
        <nav className="space-y-1" aria-label="Sommaire du guide">
          {filtered.map((g) => (
            <button
              key={g.slug}
              type="button"
              onClick={() => select(g.slug)}
              className={`w-full text-left rounded-lg px-3 py-2 text-sm transition ${
                selected?.slug === g.slug ? 'bg-blue-50 text-blue-700 font-medium' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {g.title}
            </button>
          ))}
          {!filtered.length && <p className="text-sm text-slate-400 px-3 py-2">Aucun résultat.</p>}
        </nav>
      </aside>

      <article className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 md:p-8 min-w-0">
        {selected && (
          <>
            <div className="flex items-center gap-2 text-xs font-medium text-blue-600 uppercase tracking-wide mb-1">
              <BookOpen size={14} /> {selected.category}
            </div>
            <MarkdownView source={selected.body} resolveImage={resolveImage} />
          </>
        )}
      </article>
    </div>
  );
}
