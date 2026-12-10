import type { Round } from './types';
import { isFullRound, roundStats } from './stats';

/** One line on the honour board: a first, or a best that still stands. */
export type HonourKey =
  | 'under100'
  | 'under90'
  | 'under80'
  | 'under75'
  | 'holeInOne'
  | 'firstEagle'
  | 'firstBirdie'
  | 'firstPar'
  | 'low18'
  | 'low9'
  | 'fewestPutts'
  | 'mostFairways'
  | 'lowHandicap';

export interface Honour {
  key: HonourKey;
  title: string;
  value: string;
  /** yyyy-mm-dd */
  date: string;
  course: string;
  roundId?: number;
  detail?: string;
}

export interface HandicapPoint {
  date: string;
  index: number;
}

const ORDER: HonourKey[] = [
  'under75',
  'under80',
  'under90',
  'under100',
  'holeInOne',
  'firstEagle',
  'firstBirdie',
  'firstPar',
  'low18',
  'low9',
  'lowHandicap',
  'fewestPutts',
  'mostFairways',
];

const TITLE: Record<HonourKey, string> = {
  under100: 'First round under 100',
  under90: 'First round under 90',
  under80: 'First round under 80',
  under75: 'First round under 75',
  holeInOne: 'Hole in one',
  firstEagle: 'First eagle',
  firstBirdie: 'First birdie',
  firstPar: 'First par',
  low18: 'Lowest 18-hole score',
  low9: 'Lowest 9-hole score',
  fewestPutts: 'Fewest putts, 18 holes',
  mostFairways: 'Most fairways, 18 holes',
  lowHandicap: 'Lowest handicap',
};

function oldestFirst(rounds: Round[]): Round[] {
  return [...rounds].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id ?? 0) - (b.id ?? 0)));
}

/** Everything on the board, in display order. A tie keeps the earlier round. */
export function honourBoard(rounds: Round[], handicapPoints: HandicapPoint[] = []): Honour[] {
  const found = new Map<HonourKey, Honour>();
  const put = (key: HonourKey, r: Round | null, value: string, extra: Partial<Honour> = {}) =>
    found.set(key, { key, title: TITLE[key], value, date: r?.date ?? '', course: r?.courseName ?? '', roundId: r?.id, ...extra });

  const best = { low18: Infinity, low9: Infinity, putts: Infinity, fairways: 0 };
  for (const r of oldestFirst(rounds)) {
    const s = roundStats(r);
    const full = isFullRound(r);
    if (full) {
      for (const [key, target] of [['under100', 100], ['under90', 90], ['under80', 80], ['under75', 75]] as const) {
        if (s.score < target && !found.has(key)) put(key, r, String(s.score));
      }
      if (s.score < best.low18) {
        best.low18 = s.score;
        put('low18', r, String(s.score));
      }
      if (s.putts < best.putts) {
        best.putts = s.putts;
        put('fewestPutts', r, String(s.putts));
      }
      if (s.fairways > best.fairways) {
        best.fairways = s.fairways;
        put('mostFairways', r, String(s.fairways));
      }
    } else if (r.holes.length === 9 && s.score < best.low9) {
      best.low9 = s.score;
      put('low9', r, String(s.score));
    }
    for (const h of r.holes) {
      const detail = `Hole ${h.hole}, par ${h.par}`;
      if (h.strokes === 1 && !found.has('holeInOne')) put('holeInOne', r, '1', { detail });
      else if (h.strokes <= h.par - 2 && !found.has('firstEagle')) put('firstEagle', r, String(h.strokes), { detail });
      else if (h.strokes === h.par - 1 && !found.has('firstBirdie')) put('firstBirdie', r, String(h.strokes), { detail });
      else if (h.strokes === h.par && !found.has('firstPar')) put('firstPar', r, String(h.strokes), { detail });
    }
  }

  let low: HandicapPoint | null = null;
  for (const p of handicapPoints) if (!low || p.index < low.index) low = p;
  if (low) put('lowHandicap', null, low.index.toFixed(1), { date: low.date });

  return ORDER.filter((k) => found.has(k)).map((k) => found.get(k) as Honour);
}

/** Lines a just-saved round put on the board. */
export function newHonoursForRound(rounds: Round[], roundId: number): Honour[] {
  return honourBoard(rounds).filter((h) => h.roundId === roundId);
}
