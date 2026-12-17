// PeriodFilter.tsx
// Filtre de période réutilisable : Jour (lundi → dimanche), Semaine (« semaine du »),
// Mois (janvier → décembre) et Année.
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export type PeriodMode = 'day' | 'week' | 'month' | 'year';

export const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];
export const WEEK_DAYS_FR = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

const mondayOf = (d: Date): Date => {
  const base = startOfDay(d);
  const offset = base.getDay() === 0 ? 6 : base.getDay() - 1;
  base.setDate(base.getDate() - offset);
  return base;
};

const addDays = (d: Date, n: number): Date => {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
};

const fmtDate = (d: Date) =>
  d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtShort = (d: Date) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });

/** Même convention que le reste de l'app : heure locale → UTC naïf (sans « Z ») */
export const toServerDate = (d: Date): string => d.toISOString().slice(0, 19);

export interface PeriodState {
  mode: PeriodMode;
  setMode: (m: PeriodMode) => void;
  anchorWeek: Date;
  setAnchorWeek: (d: Date) => void;
  selectedDay: Date;
  setSelectedDay: (d: Date) => void;
  selectedMonth: number;
  setSelectedMonth: (m: number) => void;
  selectedYear: number;
  setSelectedYear: (y: number) => void;
  range: { start: Date; end: Date; label: string };
}

export function usePeriodFilter(initialMode: PeriodMode = 'month'): PeriodState {
  const now = useMemo(() => new Date(), []);
  const [mode, setModeState] = useState<PeriodMode>(initialMode);
  const [anchorWeek, setAnchorWeek] = useState<Date>(() => mondayOf(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date>(() => startOfDay(new Date()));
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());

  const setMode = (m: PeriodMode) => {
    setModeState(m);
    if (m === 'day') {
      const inWeek = selectedDay >= anchorWeek && selectedDay <= endOfDay(addDays(anchorWeek, 6));
      if (!inWeek) setSelectedDay(anchorWeek);
    }
  };

  const range = useMemo(() => {
    switch (mode) {
      case 'day':
        return {
          start: startOfDay(selectedDay),
          end: endOfDay(selectedDay),
          label: `${WEEK_DAYS_FR[(selectedDay.getDay() + 6) % 7]} ${fmtDate(selectedDay)}`,
        };
      case 'week': {
        const endDay = addDays(anchorWeek, 6);
        return {
          start: anchorWeek,
          end: endOfDay(endDay),
          label: `Semaine du ${fmtDate(anchorWeek)} au ${fmtDate(endDay)}`,
        };
      }
      case 'month':
        return {
          start: new Date(selectedYear, selectedMonth, 1, 0, 0, 0, 0),
          end: new Date(selectedYear, selectedMonth + 1, 0, 23, 59, 59, 999),
          label: `${MONTHS_FR[selectedMonth]} ${selectedYear}`,
        };
      default:
        return {
          start: new Date(selectedYear, 0, 1, 0, 0, 0, 0),
          end: new Date(selectedYear, 11, 31, 23, 59, 59, 999),
          label: `Année ${selectedYear}`,
        };
    }
  }, [mode, anchorWeek, selectedDay, selectedMonth, selectedYear]);

  return {
    mode, setMode, anchorWeek, setAnchorWeek, selectedDay, setSelectedDay,
    selectedMonth, setSelectedMonth, selectedYear, setSelectedYear, range,
  };
}

export function PeriodPicker({ period }: { period: PeriodState }) {
  const {
    mode, setMode, anchorWeek, setAnchorWeek, selectedDay, setSelectedDay,
    selectedMonth, setSelectedMonth, selectedYear, setSelectedYear,
  } = period;

  const weekDays = useMemo(
    () => WEEK_DAYS_FR.map((label, i) => ({ label, date: addDays(anchorWeek, i) })),
    [anchorWeek]
  );
  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, i) => current - i);
  }, []);

  const shiftWeek = (delta: number) => {
    const next = addDays(anchorWeek, delta * 7);
    setAnchorWeek(next);
    if (mode === 'day') {
      const dow = (selectedDay.getDay() + 6) % 7;
      setSelectedDay(addDays(next, dow));
    }
  };

  const modeBtn = (m: PeriodMode, label: string) => (
    <button
      key={m}
      onClick={() => setMode(m)}
      className={`rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
        mode === m ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {modeBtn('day', 'Jour')}
        {modeBtn('week', 'Semaine')}
        {modeBtn('month', 'Mois')}
        {modeBtn('year', 'Année')}
        {(mode === 'month' || mode === 'year') && (
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="ml-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        )}
      </div>

      {(mode === 'day' || mode === 'week') && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button onClick={() => shiftWeek(-1)} className="rounded-lg border border-slate-200 p-2 hover:bg-slate-50" title="Semaine précédente">
            <ChevronLeft size={16} />
          </button>
          <span className="px-2 text-sm font-bold text-slate-700">
            Semaine du {fmtShort(anchorWeek)} au {fmtShort(addDays(anchorWeek, 6))} {addDays(anchorWeek, 6).getFullYear()}
          </span>
          <button onClick={() => shiftWeek(1)} className="rounded-lg border border-slate-200 p-2 hover:bg-slate-50" title="Semaine suivante">
            <ChevronRight size={16} />
          </button>
          <button
            onClick={() => {
              setAnchorWeek(mondayOf(new Date()));
              setSelectedDay(startOfDay(new Date()));
            }}
            className="ml-1 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200"
          >
            Cette semaine
          </button>
        </div>
      )}

      {mode === 'day' && (
        <div className="mt-3 flex flex-wrap gap-2">
          {weekDays.map(({ label, date }) => {
            const active = startOfDay(selectedDay).getTime() === date.getTime();
            return (
              <button
                key={label}
                onClick={() => setSelectedDay(date)}
                className={`rounded-xl border px-3 py-2 text-center text-sm font-semibold transition-colors ${
                  active ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="block">{label}</span>
                <span className="block text-[11px] font-normal text-slate-400">{fmtShort(date)}</span>
              </button>
            );
          })}
        </div>
      )}

      {mode === 'month' && (
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {MONTHS_FR.map((label, i) => (
            <button
              key={label}
              onClick={() => setSelectedMonth(i)}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                selectedMonth === i ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
