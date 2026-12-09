import type { Location, Slot } from '../domain/types';
import { DAY_NAMES, capacityMinutes } from '../domain/planner';
import { inputClass } from './ui';

const MINUTES = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300];
const SHORT: Record<Location, string> = { home: 'Home', range: 'Range', shortGame: 'Chipping green', course: 'Golf course' };
const LOCS: (Location | 'none')[] = ['none', 'home', 'range', 'shortGame', 'course'];

export function SlotEditor({ slots, onChange }: { slots: Slot[]; onChange: (s: Slot[]) => void }) {
  const byDay = new Map(slots.map((s) => [s.day, s]));
  const set = (day: number, patch: Partial<Slot> | null) => {
    const rest = slots.filter((s) => s.day !== day);
    if (patch === null) return onChange(rest);
    const cur = byDay.get(day) ?? { day, location: 'home' as Location, minutes: 10 };
    const next = { ...cur, ...patch };
    if (patch.location === 'course' && cur.location !== 'course') next.minutes = 240;
    onChange([...rest, next].sort((a, b) => a.day - b.day));
  };
  const nonCourse = slots.filter((s) => s.location !== 'course');
  return (
    <div className="space-y-2">
      {DAY_NAMES.map((name, day) => {
        const s = byDay.get(day);
        return (
          <div key={day} className="grid grid-cols-[3rem_1fr_6.5rem] items-center gap-2">
            <span className="font-medium text-stone-800">{name.slice(0, 3)}</span>
            <select
              aria-label={`${name}: where`}
              className={inputClass}
              value={s?.location ?? 'none'}
              onChange={(e) => (e.target.value === 'none' ? set(day, null) : set(day, { location: e.target.value as Location }))}
            >
              {LOCS.map((l) => (
                <option key={l} value={l}>
                  {l === 'none' ? 'No golf' : SHORT[l]}
                </option>
              ))}
            </select>
            <select
              aria-label={`${name}: minutes`}
              className={inputClass}
              disabled={!s}
              value={s?.minutes ?? 10}
              onChange={(e) => set(day, { minutes: Number(e.target.value) })}
            >
              {!s && <option value={10}>–</option>}
              {s && MINUTES.map((m) => (
                <option key={m} value={m}>
                  {m >= 60 ? `${m / 60} h${m % 60 ? ` ${m % 60}` : ''}` : `${m} min`}
                </option>
              ))}
            </select>
          </div>
        );
      })}
      <p className="text-sm text-stone-600">
        Practice time per week: <strong>{capacityMinutes(nonCourse)} min</strong>
        {slots.some((s) => s.location === 'course') && ' plus your round(s)'}. Be honest. The plan never asks for more.
      </p>
    </div>
  );
}
