import type { Course, PastScore, Round } from './types';
import { nineHoleRating, type HoleScore, type Rating, type ScoreInput } from './handicap';

/** 18 holes, each stroke index from 1 to 18 used once. */
export function validStrokeIndex(si?: number[]): si is number[] {
  if (!si || si.length !== 18) return false;
  const seen = new Set(si);
  return seen.size === 18 && si.every((n) => Number.isInteger(n) && n >= 1 && n <= 18);
}

export type RatedCourse = Course & { scratchRating: number; slopeRating: number };

export function isRated(c?: Course): c is RatedCourse {
  return !!c && typeof c.scratchRating === 'number' && c.scratchRating > 0 && typeof c.slopeRating === 'number' && c.slopeRating > 0;
}

/** Ratings for 18 holes, or for one nine when only the 18-hole ratings are known. */
export function ratingFor(c: RatedCourse, holes: 9 | 18, par: number): Rating {
  return holes === 18 ? { scratch: c.scratchRating, slope: c.slopeRating, par } : nineHoleRating({ scratch: c.scratchRating, slope: c.slopeRating }, par);
}

export interface MissingRatings {
  courseId?: number;
  courseName: string;
  count: number;
}

const sum = (xs: number[]) => xs.reduce((t, x) => t + x, 0);

/** Rounds and past scores as handicap scores. Those at courses without ratings are listed instead. */
export function handicapInputs(rounds: Round[], scores: PastScore[], courses: Course[]): { inputs: ScoreInput[]; missing: MissingRatings[] } {
  const byId = new Map(courses.map((c) => [c.id, c]));
  const byName = new Map(courses.map((c) => [c.name.trim().toLowerCase(), c]));
  const find = (id: number | undefined, name: string) => (id !== undefined ? byId.get(id) : undefined) ?? byName.get(name.trim().toLowerCase());
  const missing = new Map<string, MissingRatings>();
  const noteMissing = (c: Course | undefined, name: string) => {
    const key = c?.id !== undefined ? `id:${c.id}` : `name:${name.trim().toLowerCase()}`;
    const m = missing.get(key) ?? { courseId: c?.id, courseName: c?.name ?? name.trim(), count: 0 };
    m.count += 1;
    missing.set(key, m);
  };

  const inputs: ScoreInput[] = [];
  for (const r of rounds) {
    if (r.holes.length !== 9 && r.holes.length !== 18) continue;
    const c = find(r.courseId, r.courseName);
    if (!isRated(c)) {
      noteMissing(c, r.courseName);
      continue;
    }
    const holes = r.holes.length as 9 | 18;
    const si = validStrokeIndex(c.strokeIndex) ? c.strokeIndex : undefined;
    const holeScores: HoleScore[] = r.holes.map((h) => ({ hole: h.hole, par: h.par, strokes: h.strokes, ...(si ? { si: si[h.hole - 1] } : {}) }));
    inputs.push({ id: `r${r.id}`, date: r.date, label: r.courseName, holes, ...ratingFor(c, holes, sum(r.holes.map((h) => h.par))), holeScores });
  }
  for (const s of scores) {
    const c = find(s.courseId, s.courseName);
    if (!isRated(c)) {
      noteMissing(c, s.courseName);
      continue;
    }
    const pars = s.holes === 18 ? c.pars : s.nine === 'back' ? c.pars.slice(9, 18) : c.pars.slice(0, 9);
    inputs.push({ id: `s${s.id}`, date: s.date, label: s.courseName, holes: s.holes, ...ratingFor(c, s.holes, sum(pars)), total: s.score });
  }
  return { inputs, missing: [...missing.values()] };
}
