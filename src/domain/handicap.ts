/**
 * Unofficial handicap, worked out the way Golf Australia calculates a GA Handicap:
 * World Handicap System rules plus the Australian Daily Handicap formula (as changed 02/10/2025).
 *
 * What it can't do, so it stays unofficial: the daily Playing Conditions Calculation (taken as 0)
 * and anything a club's handicap committee decides.
 *
 * Pure functions with no database or screen code, so every rule is unit-tested.
 */

export type HcpFactor = 'men' | 'women';

/** Golf Australia's consistency factor in the Daily Handicap formula. */
export const CONSISTENCY: Record<HcpFactor, number> = { men: 0.9986, women: 1.0483 };
export const AUS_MULTIPLIER = 0.93;
export const MAX_INDEX = 54;
export const NEUTRAL_SLOPE = 113;
/** Scores that make up a full record; the lowest 8 of these count. */
export const RECORD_SIZE = 20;

export interface Rating {
  scratch: number;
  slope: number;
  par: number;
}

export interface HoleScore {
  par: number;
  strokes: number;
  /** Stroke index, 1 = hardest hole on the course. */
  si?: number;
  /** Hole number, for messages. Defaults to the position + 1. */
  hole?: number;
}

export interface ScoreInput extends Rating {
  id: string;
  /** yyyy-mm-dd */
  date: string;
  /** Course name */
  label: string;
  /** 9-hole scores carry 9-hole ratings. */
  holes: 9 | 18;
  /** Hole-by-hole scores; adjusted to net double bogey here. */
  holeScores?: HoleScore[];
  /** A total typed in without hole scores; taken as already adjusted. */
  total?: number;
}

const round1 = (x: number) => Math.round(Number((x * 10).toFixed(6))) / 10;
const roundWhole = (x: number) => Math.round(Number(x.toFixed(6)));

/** 113 ÷ Slope Rating × (adjusted score − Scratch Rating), to one decimal. */
export function scoreDifferential(adjusted: number, scratch: number, slope: number): number {
  return round1((NEUTRAL_SLOPE / slope) * (adjusted - scratch));
}

/** How many of the lowest differentials count, and the adjustment, by number of scores (WHS Rule 5.2a). */
export function tableFor(n: number): { used: number; adjust: number } | null {
  if (n < 3) return null;
  if (n === 3) return { used: 1, adjust: -2 };
  if (n === 4) return { used: 1, adjust: -1 };
  if (n === 5) return { used: 1, adjust: 0 };
  if (n === 6) return { used: 2, adjust: -1 };
  if (n <= 8) return { used: 2, adjust: 0 };
  if (n <= 11) return { used: 3, adjust: 0 };
  if (n <= 14) return { used: 4, adjust: 0 };
  if (n <= 16) return { used: 5, adjust: 0 };
  if (n <= 18) return { used: 6, adjust: 0 };
  if (n === 19) return { used: 7, adjust: 0 };
  return { used: 8, adjust: 0 };
}

export interface IndexResult {
  index: number;
  used: number;
  adjust: number;
  /** How many scores were looked at (at most 20). */
  considered: number;
  /** Positions, in the list given, of the differentials that count. */
  counting: number[];
}

/** Handicap from differentials listed oldest first. Null with fewer than three. */
export function handicapFromDifferentials(diffs: number[]): IndexResult | null {
  const start = Math.max(0, diffs.length - RECORD_SIZE);
  const window = diffs.slice(start).map((d, i) => ({ d, pos: start + i }));
  const t = tableFor(window.length);
  if (!t) return null;
  // Lowest first; on a tie the more recent score is the one marked as counting.
  const lowest = [...window].sort((a, b) => a.d - b.d || b.pos - a.pos).slice(0, t.used);
  const avg = lowest.reduce((s, x) => s + x.d, 0) / t.used;
  return {
    index: Math.min(MAX_INDEX, round1(avg + t.adjust)),
    used: t.used,
    adjust: t.adjust,
    considered: window.length,
    counting: lowest.map((x) => x.pos).sort((a, b) => a - b),
  };
}

/**
 * Golf Australia's Daily Handicap:
 * ((handicap × Slope ÷ 113) + (Scratch Rating − par)) × 0.93 × consistency factor, to a whole number.
 * For 9 holes, half the handicap with the 9-hole ratings. With no factor chosen yet, 1 is used.
 */
export function dailyHandicap(index: number, r: Rating, holes: 9 | 18, factor: HcpFactor | null): number {
  const hi = holes === 9 ? index / 2 : index;
  const cf = factor ? CONSISTENCY[factor] : 1;
  return roundWhole((hi * (r.slope / NEUTRAL_SLOPE) + (r.scratch - r.par)) * AUS_MULTIPLIER * cf);
}

/**
 * Shots received on each hole, in the order given. The holes played are ranked by stroke index
 * (1 = hardest), so a 9-hole round shares its shots over its own nine.
 */
export function strokesReceived(dh: number, sis: number[]): number[] {
  const n = sis.length;
  if (n === 0) return [];
  const rank = new Array<number>(n);
  sis
    .map((si, i) => ({ si, i }))
    .sort((a, b) => a.si - b.si || a.i - b.i)
    .forEach((o, r) => (rank[o.i] = r + 1));
  if (dh >= 0) {
    const base = Math.floor(dh / n);
    const extra = dh - base * n;
    return rank.map((r) => base + (r <= extra ? 1 : 0));
  }
  // Plus handicap: shots go back on the easiest holes.
  const back = -dh;
  const base = Math.floor(back / n);
  const extra = back - base * n;
  return rank.map((r) => -(base + (r > n - extra ? 1 : 0)));
}

export interface CappedHole {
  hole: number;
  from: number;
  to: number;
}

export interface Adjusted {
  total: number;
  capped: CappedHole[];
  /** True when there was no stroke index and the extra shots had to be placed by the app. */
  approximate: boolean;
}

/** Each hole capped at net double bogey (par + 2 + shots received). With no handicap yet: par + 5. */
export function adjustedGross(holes: HoleScore[], dh: number | null): Adjusted {
  const n = holes.length;
  let caps: number[];
  let approximate = false;
  if (dh === null) {
    caps = holes.map((h) => h.par + 5);
  } else if (holes.every((h) => typeof h.si === 'number')) {
    const shots = strokesReceived(dh, holes.map((h) => h.si as number));
    caps = holes.map((h, i) => h.par + 2 + shots[i]);
  } else {
    // No stroke index: share the shots evenly, then put the extras where they matter most.
    approximate = true;
    const sign = dh < 0 ? -1 : 1;
    const base = Math.floor(Math.abs(dh) / n);
    const extra = Math.abs(dh) - base * n;
    caps = holes.map((h) => h.par + 2 + sign * base);
    const byNeed = holes
      .map((h, i) => ({ i, over: h.strokes - caps[i] }))
      .sort((a, b) => (sign > 0 ? b.over - a.over : a.over - b.over) || a.i - b.i);
    for (const { i } of byNeed.slice(0, extra)) caps[i] += sign;
  }
  const capped: CappedHole[] = [];
  let total = 0;
  holes.forEach((h, i) => {
    const counted = Math.min(h.strokes, caps[i]);
    if (counted < h.strokes) capped.push({ hole: h.hole ?? i + 1, from: h.strokes, to: counted });
    total += counted;
  });
  return { total, capped, approximate };
}

/** Soft cap: any rise beyond 3.0 above the low handicap is halved. Hard cap: never more than 5.0 above it. */
export function applyCaps(raw: number, low: number): number {
  let x = raw;
  if (x > low + 3) x = low + 3 + (x - low - 3) / 2;
  return round1(Math.min(x, low + 5));
}

export interface IndexPoint {
  date: string;
  index: number;
}

const DAY_MS = 86_400_000;
function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Lowest handicap in force during the 365 days before `latest`. Points oldest first. */
export function lowHandicap(points: IndexPoint[], latest: string): number | null {
  const start = addDays(latest, -365);
  let low: number | null = null;
  let inForceAtStart: number | null = null;
  for (const p of points) {
    if (p.date < start) inForceAtStart = p.index;
    else if (p.date < latest) low = low === null ? p.index : Math.min(low, p.index);
  }
  if (inForceAtStart !== null) low = low === null ? inForceAtStart : Math.min(low, inForceAtStart);
  return low;
}

/** How one score (a round or a typed-in score) was treated. */
export interface ScoreDetail {
  id: string;
  holes: 9 | 18;
  /** Daily Handicap used for its net double bogey caps; null before there was a handicap. */
  dailyHandicap: number | null;
  gross: number | null;
  adjusted: number;
  capped: CappedHole[];
  approximate: boolean;
  /** The record entry it went into; null while a 9-hole score waits for its partner. */
  entryId: string | null;
}

/** One 18-hole score in the record (a 9-hole pair counts as one). */
export interface RecordEntry extends Rating {
  id: string;
  date: string;
  label: string;
  sourceIds: string[];
  adjusted: number;
  differential: number;
  /** Total exceptional-score cuts applied to this differential (0, −1, −2, …). */
  esr: number;
  /** The cut this score itself triggered: 0, 1 or 2. */
  exceptional: number;
  indexAfter: number | null;
}

export interface HandicapRecord {
  entries: RecordEntry[];
  index: number | null;
  /** Change from the previous handicap, e.g. −0.8. */
  change: number | null;
  /** Entry ids counting now. */
  counting: string[];
  used: number;
  adjust: number;
  considered: number;
  lowIndex: number | null;
  points: (IndexPoint & { id: string })[];
  pendingNine: { id: string; date: string; label: string } | null;
  /** 18-hole scores still needed for a first handicap. */
  scoresToFirst: number;
  byId: Record<string, ScoreDetail>;
}

/** Works through every score in date order, the way the official record is built. */
export function buildHandicapRecord(inputs: ScoreInput[], factor: HcpFactor | null): HandicapRecord {
  const sorted = [...inputs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const entries: RecordEntry[] = [];
  const byId: Record<string, ScoreDetail> = {};
  const points: (IndexPoint & { id: string })[] = [];
  let index: number | null = null;
  let previous: number | null = null;
  let lowIndex: number | null = null;
  let current: IndexResult | null = null;
  let pending: { input: ScoreInput; detail: ScoreDetail } | null = null;

  for (const s of sorted) {
    const dh = index === null ? null : dailyHandicap(index, s, s.holes, factor);
    const detail: ScoreDetail = { id: s.id, holes: s.holes, dailyHandicap: dh, gross: null, adjusted: s.total ?? 0, capped: [], approximate: false, entryId: null };
    if (s.holeScores && s.holeScores.length > 0) {
      const a = adjustedGross(s.holeScores, dh);
      detail.adjusted = a.total;
      detail.capped = a.capped;
      detail.approximate = a.approximate;
      detail.gross = s.holeScores.reduce((t, h) => t + h.strokes, 0);
    }
    byId[s.id] = detail;

    let base: Omit<RecordEntry, 'differential' | 'esr' | 'exceptional' | 'indexAfter'>;
    if (s.holes === 9) {
      if (!pending) {
        pending = { input: s, detail };
        continue;
      }
      const a = pending.input;
      base = {
        id: `${a.id}+${s.id}`,
        date: s.date,
        label: a.label === s.label ? s.label : `${a.label} + ${s.label}`,
        sourceIds: [a.id, s.id],
        adjusted: pending.detail.adjusted + detail.adjusted,
        scratch: round1(a.scratch + s.scratch),
        slope: Math.round((a.slope + s.slope) / 2),
        par: a.par + s.par,
      };
      pending.detail.entryId = base.id;
      pending = null;
    } else {
      base = { id: s.id, date: s.date, label: s.label, sourceIds: [s.id], adjusted: detail.adjusted, scratch: s.scratch, slope: s.slope, par: s.par };
    }
    detail.entryId = base.id;
    const entry: RecordEntry = { ...base, differential: scoreDifferential(base.adjusted, base.scratch, base.slope), esr: 0, exceptional: 0, indexAfter: null };
    entries.push(entry);

    // Exceptional score: judged against the handicap in force when it was played.
    if (index !== null) {
      const gap = round1(index - entry.differential);
      const cut = gap >= 10 ? 2 : gap >= 7 ? 1 : 0;
      if (cut) {
        entry.exceptional = cut;
        for (const e of entries.slice(-RECORD_SIZE)) e.esr -= cut;
      }
    }

    const res = handicapFromDifferentials(entries.map((e) => round1(e.differential + e.esr)));
    if (res) {
      let next = res.index;
      if (entries.length >= RECORD_SIZE) {
        lowIndex = lowHandicap(points, entry.date);
        if (lowIndex !== null) next = Math.min(MAX_INDEX, applyCaps(next, lowIndex));
      }
      previous = index;
      index = next;
      current = res;
      entry.indexAfter = next;
      points.push({ id: entry.id, date: entry.date, index: next });
    }
  }

  return {
    entries,
    index,
    change: index !== null && previous !== null ? round1(index - previous) : null,
    counting: current ? current.counting.map((p) => entries[p].id) : [],
    used: current?.used ?? 0,
    adjust: current?.adjust ?? 0,
    considered: current?.considered ?? 0,
    lowIndex,
    points,
    pendingNine: pending ? { id: pending.input.id, date: pending.input.date, label: pending.input.label } : null,
    scoresToFirst: Math.max(0, 3 - entries.length),
    byId,
  };
}

/**
 * The highest 18-hole score at a course that would bring the handicap down, found by trying each
 * score in turn. Null before there is a handicap.
 */
export function scoreToLower(inputs: ScoreInput[], rating: Rating, date: string, factor: HcpFactor | null): number | null {
  const now = buildHandicapRecord(inputs, factor).index;
  if (now === null) return null;
  let best: number | null = null;
  for (let t = Math.floor(rating.scratch - 30); t <= Math.ceil(rating.scratch + 90); t++) {
    const next = buildHandicapRecord([...inputs, { id: '__next', date, label: '', holes: 18, ...rating, total: t }], factor).index;
    if (next !== null && next < now) best = t;
    else if (best !== null) break;
  }
  return best;
}

/** 9-hole ratings when only the 18-hole ones are known: half the Scratch Rating, same Slope. */
export function nineHoleRating(r18: { scratch: number; slope: number }, par9: number): Rating {
  return { scratch: round1(r18.scratch / 2), slope: r18.slope, par: par9 };
}
