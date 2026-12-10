// modules/guide/markdown.tsx
// Mini-rendu Markdown (sans dépendance, sans HTML brut → pas de risque d'injection).
// Géré : # ## ###, paragraphes, listes à puces / numérotées, > citations (astuces),
// ``` code ```, --- , **gras**, *italique*, `code`, [lien](url), ![image](chemin).
import { type ReactNode } from 'react';

export interface GuideMeta {
  title: string;
  summary: string;
  order: number;
  roles: string[]; // vide = tous les rôles
  category: string;
}

export function parseFrontMatter(raw: string): { meta: Record<string, string>; body: string } {
  const text = raw.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  m[1].split('\n').forEach((line) => {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  });
  return { meta, body: text.slice(m[0].length) };
}

const isSafeUrl = (u: string) => /^(https?:\/\/|mailto:|\/)/i.test(u);

/** Résout un chemin d'image du .md vers son URL empaquetée par Vite. */
export type ImageResolver = (src: string) => string | undefined;

function renderInline(text: string, resolveImage: ImageResolver, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(!\[([^\]]*)\]\(([^)]+)\))|(\[([^\]]+)\]\(([^)]+)\))|(\*\*([^*]+)\*\*)|(`([^`]+)`)|(\*([^*]+)\*)/g;
  let last = 0;
  let i = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${keyPrefix}-${i++}`;
    if (m[1]) out.push(<GuideImage key={k} alt={m[2]} src={m[3]} resolve={resolveImage} />);
    else if (m[4]) {
      const url = m[6].trim();
      out.push(
        isSafeUrl(url) ? (
          <a key={k} href={url} target={url.startsWith('/') ? undefined : '_blank'} rel="noopener noreferrer" className="text-blue-600 underline">
            {m[5]}
          </a>
        ) : (
          m[5]
        ),
      );
    } else if (m[7]) out.push(<strong key={k} className="font-semibold text-slate-900">{m[8]}</strong>);
    else if (m[9]) out.push(<code key={k} className="px-1.5 py-0.5 rounded bg-slate-100 text-[0.85em] text-slate-800">{m[10]}</code>);
    else if (m[11]) out.push(<em key={k}>{m[12]}</em>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function GuideImage({ src, alt, resolve }: { src: string; alt: string; resolve: ImageResolver }) {
  const url = resolve(src.trim());
  if (!url) {
    return (
      <span className="block my-4 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 text-slate-400 text-sm text-center py-10 px-4">
        Image à ajouter : <code>{src}</code>
      </span>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block my-4">
      <img src={url} alt={alt} loading="lazy" className="w-full rounded-xl border border-slate-200 shadow-sm" />
      {alt && <span className="block text-xs text-slate-500 text-center mt-1.5">{alt}</span>}
    </a>
  );
}

export function MarkdownView({ source, resolveImage }: { source: string; resolveImage: ImageResolver }) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const nodes: ReactNode[] = [];
  let i = 0;
  let key = 0;
  const inline = (t: string) => renderInline(t, resolveImage, `i${key}`);

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    // Bloc de code
    if (line.trim().startsWith('```')) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) buf.push(lines[i++]);
      i++;
      nodes.push(<pre key={key++} className="my-4 rounded-lg bg-slate-900 text-slate-100 text-sm p-4 overflow-x-auto"><code>{buf.join('\n')}</code></pre>);
      continue;
    }
    // Titres
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      const cls = level === 1 ? 'text-2xl font-bold text-slate-900 mt-2 mb-3'
        : level === 2 ? 'text-lg font-semibold text-slate-900 mt-6 mb-2'
        : 'text-base font-semibold text-slate-800 mt-4 mb-1.5';
      const Tag = (`h${level}`) as 'h1' | 'h2' | 'h3';
      nodes.push(<Tag key={key++} className={cls}>{inline(h[2])}</Tag>);
      i++; continue;
    }
    if (/^---+$/.test(line.trim())) { nodes.push(<hr key={key++} className="my-6 border-slate-200" />); i++; continue; }

    // Image seule sur sa ligne
    const img = line.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (img) { nodes.push(<GuideImage key={key++} alt={img[1]} src={img[2]} resolve={resolveImage} />); i++; continue; }

    // Citation = astuce / remarque
    if (line.startsWith('>')) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) buf.push(lines[i++].replace(/^>\s?/, ''));
      nodes.push(
        <div key={key++} className="my-4 rounded-lg border-l-4 border-blue-400 bg-blue-50 px-4 py-3 text-sm text-slate-700">
          {inline(buf.join(' '))}
        </div>,
      );
      continue;
    }
    // Listes
    if (/^\s*([-*])\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && (ordered ? /^\s*\d+\.\s+/.test(lines[i]) : /^\s*([-*])\s+/.test(lines[i]))) {
        items.push(lines[i].replace(/^\s*(?:[-*]|\d+\.)\s+/, ''));
        i++;
      }
      const L = ordered ? 'ol' : 'ul';
      nodes.push(
        <L key={key++} className={`my-3 space-y-1.5 pl-6 text-slate-700 ${ordered ? 'list-decimal' : 'list-disc'}`}>
          {items.map((t, n) => <li key={n}>{renderInline(t, resolveImage, `l${key}-${n}`)}</li>)}
        </L>,
      );
      continue;
    }
    // Paragraphe
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|>|```|---+$|\s*([-*]|\d+\.)\s+)/.test(lines[i]) && !/^!\[[^\]]*\]\([^)]+\)$/.test(lines[i].trim())) buf.push(lines[i++]);
    if (!buf.length) { buf.push(lines[i++]); }
    nodes.push(<p key={key++} className="my-3 leading-relaxed text-slate-700">{inline(buf.join(' '))}</p>);
  }
  return <div>{nodes}</div>;
}
