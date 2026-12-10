import type { FocusArea, Location, PlannedSession, Slot, StageId, WeekPlan } from './types';
import { DRILLS, FALLBACK_DRILL, drillsFor, getDrill } from './drills';

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const LOCATION_LABEL: Record<Location, string> = {
  home: 'Home',
  range: 'Driving range',
  shortGame: 'Chipping and putting green',
  course: 'On the course',
};

const WARM_UP: Record<Location, { text: string; minutes: number }> = {
  home: { text: '2 min: 10 slow practice strokes or swings, no ball.', minutes: 2 },
  range: { text: '5 min: stretch, then 10 half-swing wedges building to full.', minutes: 5 },
  shortGame: { text: '3 min: 10 short putts and 5 easy chips.', minutes: 3 },
  course: { text: '10 min before tee-off: 5 chips, 10 putts, a few half swings.', minutes: 0 },
};

/** Minimum dose for a busy week: three 10-minute sessions at home. */
export const BUSY_SLOTS: Slot[] = [
  { day: 0, location: 'home', minutes: 10 },
  { day: 2, location: 'home', minutes: 10 },
  { day: 4, location: 'home', minutes: 10 },
];

/** Monday of the week containing d, as yyyy-mm-dd (local time). */
export function weekStartOf(d: Date): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - dow);
  return isoDate(x);
}

/** ISO week number (weeks run Monday to Sunday; week 1 holds the year's first Thursday). */
export function isoWeek(d: Date): number {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  x.setUTCDate(x.getUTCDate() + 3 - ((x.getUTCDay() + 6) % 7)); // that week's Thursday
  const jan1 = Date.UTC(x.getUTCFullYear(), 0, 1);
  return Math.floor((x.getTime() - jan1) / 86_400_000 / 7) + 1;
}

export function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Day index 0 (Mon) … 6 (Sun) for a date. */
export function dayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

/** Simple deterministic number from a string, so a week's plan is stable. */
function seedOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export interface PlanInput {
  weekStart: string;
  slots: Slot[];
  stage: StageId;
  focus: FocusArea;
  secondFocus?: FocusArea;
  busy: boolean;
  extraDrillIds?: string[];
}

/**
 * Build the week. Every session fits inside its slot's minutes, so the
 * week never asks for more time than you said you have.
 */
export function buildWeekPlan(input: PlanInput): WeekPlan {
  const slots = (input.busy ? BUSY_SLOTS : input.slots).slice().sort((a, b) => a.day - b.day);
  const seed = seedOf(input.weekStart);
  const used = new Map<string, number>();
  const extra = (input.extraDrillIds ?? []).filter((id) => getDrill(id));
  const sessions: PlannedSession[] = [];

  slots.forEach((slot, i) => {
    if (slot.minutes <= 0) return;
    const warm = WARM_UP[slot.location];
    const warmMinutes = slot.minutes - warm.minutes >= 5 ? warm.minutes : 0;
    const drillMinutes = slot.minutes - warmMinutes;

    // Alternate primary/secondary focus when a second focus exists (2 of 3 sessions on primary).
    const focusOrder: FocusArea[] =
      input.secondFocus && i % 3 === 2 ? [input.secondFocus, input.focus] : [input.focus, ...(input.secondFocus ? [input.secondFocus] : [])];

    let drillId: string | undefined;
    let focus: FocusArea = input.focus;

    // A drill added from a swing review gets first claim on a matching slot.
    const extraIdx = extra.findIndex((id) => {
      const d = getDrill(id)!;
      return d.locations.includes(slot.location) && d.minMinutes <= drillMinutes;
    });
    if (extraIdx >= 0) {
      drillId = extra.splice(extraIdx, 1)[0];
      focus = getDrill(drillId)!.focus;
    }

    for (const f of focusOrder) {
      if (drillId) break;
      const options = drillsFor(f, slot.location, input.stage, drillMinutes);
      if (options.length) {
        // Prefer the least-used drill this week; rotate by seed for variety.
        const sorted = options
          .map((d, idx) => ({ d, n: used.get(d.id) ?? 0, r: (idx + seed + i) % options.length }))
          .sort((a, b) => a.n - b.n || a.r - b.r);
        drillId = sorted[0].d.id;
        focus = f;
      }
    }
    if (!drillId) {
      // No drill for the focus here: use a sensible general drill for the location.
      const fb = getDrill(FALLBACK_DRILL[slot.location]);
      const fits = fb && fb.minMinutes <= drillMinutes ? fb : DRILLS.find((d) => d.locations.includes(slot.location) && d.minMinutes <= drillMinutes);
      if (!fits) return; // nothing fits this slot — skip rather than over-commit
      drillId = fits.id;
      focus = fits.focus;
    }
    used.set(drillId, (used.get(drillId) ?? 0) + 1);
    sessions.push({
      key: `${input.weekStart}-${i}`,
      day: slot.day,
      location: slot.location,
      minutes: slot.minutes,
      warmUp: warmMinutes > 0 ? warm.text : slot.location === 'course' ? warm.text : 'Straight in: no warm-up needed.',
      drillId,
      focus,
      done: false,
    });
  });

  return {
    weekStart: input.weekStart,
    busy: input.busy,
    focus: input.focus,
    secondFocus: input.secondFocus,
    sessions,
    extraDrillIds: input.extraDrillIds ?? [],
  };
}

export function plannedMinutes(plan: WeekPlan): number {
  return plan.sessions.reduce((t, s) => t + s.minutes, 0);
}

export function capacityMinutes(slots: Slot[]): number {
  return slots.reduce((t, s) => t + s.minutes, 0);
}

/** Share of planned sessions completed across the given weeks (0–100), or null if none planned. */
export function commitmentKept(plans: WeekPlan[]): number | null {
  const total = plans.reduce((t, p) => t + p.sessions.length, 0);
  if (total === 0) return null;
  const done = plans.reduce((t, p) => t + p.sessions.filter((s) => s.done).length, 0);
  return Math.round((done / total) * 100);
}
