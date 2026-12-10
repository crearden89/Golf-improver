import { describe, expect, it } from 'vitest';
import {
  adjustedGross,
  applyCaps,
  buildHandicapRecord,
  dailyHandicap,
  handicapFromDifferentials,
  lowHandicap,
  scoreDifferential,
  scoreToLower,
  strokesReceived,
  type HoleScore,
  type ScoreInput,
} from './handicap';

/** Slope 113 makes the differential equal to adjusted score minus Scratch Rating. */
function quick(id: string, date: string, diff: number, extra: Partial<ScoreInput> = {}): ScoreInput {
  return { id, date, label: 'Test course', holes: 18, scratch: 72, slope: 113, par: 72, total: 72 + diff, ...extra };
}

const SI_IN_ORDER = Array.from({ length: 18 }, (_, i) => i + 1);

function card(strokes: number[], par = 4, withSi = true): HoleScore[] {
  return strokes.map((s, i) => (withSi ? { par, strokes: s, si: i + 1 } : { par, strokes: s }));
}

describe('score differential', () => {
  it('is 113 ÷ Slope × (adjusted score − Scratch Rating), to one decimal', () => {
    expect(scoreDifferential(98, 70.0, 125)).toBe(25.3);
  });
});

describe('handicap from differentials', () => {
  it('needs at least three scores', () => {
    expect(handicapFromDifferentials([30, 31])).toBeNull();
  });
  it('3 scores: lowest 1 minus 2.0', () => {
    expect(handicapFromDifferentials([30.1, 28.4, 33.0])).toMatchObject({ index: 26.4, used: 1, adjust: -2 });
  });
  it('4 scores: lowest 1 minus 1.0', () => {
    expect(handicapFromDifferentials([30, 29, 31, 33])).toMatchObject({ index: 28.0, used: 1, adjust: -1 });
  });
  it('6 scores: average of lowest 2 minus 1.0', () => {
    expect(handicapFromDifferentials([20, 22, 25, 30, 31, 33])).toMatchObject({ index: 20.0, used: 2, adjust: -1 });
  });
  it('20 scores: average of lowest 8', () => {
    const d = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(handicapFromDifferentials(d)).toMatchObject({ index: 4.5, used: 8, adjust: 0 });
  });
  it('only the most recent 20 count', () => {
    const d = [0, 0, 0, 0, 0, ...Array.from({ length: 20 }, (_, i) => i + 1)];
    expect(handicapFromDifferentials(d)?.index).toBe(4.5);
  });
  it('reports which scores count, by position in the list given', () => {
    expect(handicapFromDifferentials([30.1, 28.4, 33.0])?.counting).toEqual([1]);
  });
  it('never goes above 54.0', () => {
    expect(handicapFromDifferentials([70, 71, 72])?.index).toBe(54);
  });
});

describe('Daily Handicap (Golf Australia formula)', () => {
  const course = { scratch: 72, slope: 124, par: 70 };
  it('18 holes, men and boys factor', () => {
    expect(dailyHandicap(15.2, course, 18, 'men')).toBe(17);
  });
  it('18 holes, women and girls factor', () => {
    expect(dailyHandicap(15.2, course, 18, 'women')).toBe(18);
  });
  it('9 holes uses half the handicap and the 9-hole ratings', () => {
    expect(dailyHandicap(26.4, { scratch: 35, slope: 125, par: 36 }, 9, 'men')).toBe(13);
  });
});

describe('shots received per hole', () => {
  it('Daily Handicap 25 gives 2 shots on stroke index 1–7 and 1 on the rest', () => {
    const s = strokesReceived(25, SI_IN_ORDER);
    expect(s.slice(0, 7)).toEqual([2, 2, 2, 2, 2, 2, 2]);
    expect(s.slice(7)).toEqual(Array(11).fill(1));
  });
  it('a 9-hole round ranks its own nine holes by stroke index', () => {
    expect(strokesReceived(12, [1, 3, 5, 7, 9, 11, 13, 15, 17])).toEqual([2, 2, 2, 1, 1, 1, 1, 1, 1]);
  });
});

describe('adjusted gross score (net double bogey)', () => {
  it('counts a 9 on a par 4, stroke index 10, as 7 off a Daily Handicap of 25', () => {
    const strokes = Array(18).fill(5);
    strokes[9] = 9;
    const r = adjustedGross(card(strokes), 25);
    expect(r.total).toBe(17 * 5 + 7);
    expect(r.capped).toEqual([{ hole: 10, from: 9, to: 7 }]);
    expect(r.approximate).toBe(false);
  });
  it('counts a 9 on stroke index 3 as 8 (two shots received)', () => {
    const strokes = Array(18).fill(5);
    strokes[2] = 9;
    expect(adjustedGross(card(strokes), 25).total).toBe(17 * 5 + 8);
  });
  it('before there is a handicap, caps every hole at par + 5', () => {
    const strokes = Array(18).fill(5);
    strokes[0] = 11;
    expect(adjustedGross(card(strokes), null).total).toBe(17 * 5 + 9);
  });
  it('without a stroke index, puts the extra shots on the worst holes and says so', () => {
    const strokes = Array(18).fill(5);
    strokes[0] = 9;
    strokes[1] = 8;
    const r = adjustedGross(card(strokes, 4, false), 19);
    expect(r.approximate).toBe(true);
    expect(r.total).toBe(16 * 5 + 8 + 7);
  });
});

describe('caps against the lowest handicap of the past year', () => {
  it('halves any rise beyond 3.0', () => {
    expect(applyCaps(25.0, 20.0)).toBe(24.0);
  });
  it('never sits more than 5.0 above it', () => {
    expect(applyCaps(28.0, 20.0)).toBe(25.0);
  });
  it('leaves a small rise alone', () => {
    expect(applyCaps(22.0, 20.0)).toBe(22.0);
  });
  it('takes the lowest handicap in force during the 365 days before the latest score', () => {
    const points = [
      { date: '2025-01-01', index: 12 },
      { date: '2025-06-01', index: 9 },
      { date: '2026-02-01', index: 11 },
    ];
    expect(lowHandicap(points, '2026-03-01')).toBe(9);
    expect(lowHandicap(points, '2027-03-01')).toBe(11);
  });
});

describe('handicap record', () => {
  it('gives a first handicap after three 18-hole scores', () => {
    const two = buildHandicapRecord([quick('a', '2026-11-01', 30), quick('b', '2026-11-08', 31)], 'men');
    expect(two.index).toBeNull();
    expect(two.scoresToFirst).toBe(1);
    const three = buildHandicapRecord(
      [quick('a', '2026-11-01', 30), quick('b', '2026-11-08', 31), quick('c', '2026-11-15', 32)],
      'men',
    );
    expect(three.index).toBe(28.0);
    expect(three.counting).toEqual(['a']);
  });

  it('works through scores in date order', () => {
    const r = buildHandicapRecord(
      [quick('late', '2026-11-20', 32), quick('early', '2026-11-01', 30), quick('mid', '2026-11-10', 31)],
      'men',
    );
    expect(r.entries.map((e) => e.id)).toEqual(['early', 'mid', 'late']);
  });

  it('joins two 9-hole scores into one 18-hole score', () => {
    const r = buildHandicapRecord(
      [
        { id: 'n1', date: '2026-11-01', label: 'A', holes: 9, scratch: 35, slope: 120, par: 36, total: 50 },
        { id: 'n2', date: '2026-11-05', label: 'B', holes: 9, scratch: 36, slope: 126, par: 36, total: 52 },
      ],
      'men',
    );
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ adjusted: 102, scratch: 71, slope: 123, sourceIds: ['n1', 'n2'], date: '2026-11-05' });
    expect(r.entries[0].differential).toBe(28.5);
    expect(r.pendingNine).toBeNull();
  });

  it('holds a lone 9-hole score until its partner arrives', () => {
    const r = buildHandicapRecord(
      [{ id: 'n1', date: '2026-11-01', label: 'A', holes: 9, scratch: 35, slope: 120, par: 36, total: 50 }],
      'men',
    );
    expect(r.entries).toHaveLength(0);
    expect(r.pendingNine?.id).toBe('n1');
  });

  it('an exceptional score 7.0 or more below takes 1.0 off the last 20', () => {
    const r = buildHandicapRecord(
      [quick('a', '2026-11-01', 30), quick('b', '2026-11-02', 31), quick('c', '2026-11-03', 32), quick('d', '2026-11-04', 20.5)],
      'men',
    );
    expect(r.entries.map((e) => e.esr)).toEqual([-1, -1, -1, -1]);
    expect(r.index).toBe(18.5);
  });

  it('10.0 or more below takes 2.0 off', () => {
    const r = buildHandicapRecord(
      [quick('a', '2026-11-01', 30), quick('b', '2026-11-02', 31), quick('c', '2026-11-03', 32), quick('d', '2026-11-04', 17.9)],
      'men',
    );
    expect(r.entries[3].esr).toBe(-2);
    expect(r.index).toBe(14.9);
  });

  it('caps each hole using the handicap from before the round', () => {
    const strokes = Array(18).fill(5);
    strokes[17] = 10;
    const r = buildHandicapRecord(
      [
        quick('a', '2026-11-01', 30),
        quick('b', '2026-11-02', 31),
        quick('c', '2026-11-03', 32),
        { id: 'r4', date: '2026-11-10', label: 'T', holes: 18, scratch: 72, slope: 113, par: 72, holeScores: card(strokes) },
      ],
      'men',
    );
    const d = r.byId['r4'];
    expect(d.dailyHandicap).toBe(26);
    expect(d.adjusted).toBe(17 * 5 + 7);
    expect(d.capped).toEqual([{ hole: 18, from: 10, to: 7 }]);
  });

  it('applies the caps once there are 20 scores', () => {
    const day = (start: string, n: number) => new Date(Date.parse(`${start}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
    const good = Array.from({ length: 25 }, (_, i) => quick(`g${i}`, day('2025-01-01', i), 10));
    const bad = Array.from({ length: 20 }, (_, i) => quick(`b${i}`, day('2026-03-01', i), 30));
    const r = buildHandicapRecord([...good, ...bad], 'men');
    expect(r.lowIndex).toBe(10);
    // Uncapped it would be 30.0; the soft cap makes it 21.5 and the hard cap 15.0.
    expect(r.index).toBe(15);
  });

  it('tracks the change from the previous handicap', () => {
    const r = buildHandicapRecord(
      [quick('a', '2026-11-01', 30), quick('b', '2026-11-02', 31), quick('c', '2026-11-03', 32), quick('d', '2026-11-04', 28)],
      'men',
    );
    expect(r.index).toBe(27.0);
    expect(r.change).toBe(-1.0);
  });
});

describe('score that lowers the handicap', () => {
  const base = [quick('a', '2026-11-01', 30), quick('b', '2026-11-02', 31), quick('c', '2026-11-03', 32)];
  it('finds the highest score that brings it down', () => {
    expect(scoreToLower(base, { scratch: 72, slope: 113, par: 72 }, '2026-12-01', 'men')).toBe(100);
  });
  it('has no answer before there is a handicap', () => {
    expect(scoreToLower(base.slice(0, 2), { scratch: 72, slope: 113, par: 72 }, '2026-12-01', 'men')).toBeNull();
  });
});
