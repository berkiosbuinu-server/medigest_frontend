import { Code2, Workflow, BrainCircuit, Languages, Server, Check, Laptop, Baby, Rocket, type LucideIcon } from 'lucide-react';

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

export default function ServiceCard({ k, title, desc, points }: { k: string; title: string; desc: string; points: string[] }) {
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
