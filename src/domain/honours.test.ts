import { describe, expect, it } from 'vitest';
import { honourBoard, newHonoursForRound } from './honours';
import type { HoleEntry, Round } from './types';

function hole(n: number, par: number, strokes: number, extra: Partial<HoleEntry> = {}): HoleEntry {
  return { hole: n, par, strokes, putts: 2, tee: par === 3 ? 'na' : 'left', penalties: 0, chips: 0, bunkerShots: 0, ...extra };
}

/** 18 par-4 holes adding up to `total` strokes (5s and 6s for scores over 90). */
function strokesFor(total: number, n = 18): number[] {
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

function round(id: number, date: string, strokes: number[], extra: Partial<Round> = {}): Round {
  return { id, date, courseName: 'Albert Park', holes: strokes.map((s, i) => hole(i + 1, 4, s)), ...extra };
}

const byKey = (rounds: Round[]) => Object.fromEntries(honourBoard(rounds).map((h) => [h.key, h]));

describe('honour board', () => {
  it('is empty with no rounds', () => {
    expect(honourBoard([])).toEqual([]);
  });

  it('records the first 18-hole round under 100, with its date and course', () => {
    const b = byKey([round(1, '2026-10-01', strokesFor(104)), round(2, '2026-10-08', strokesFor(98)), round(3, '2026-10-15', strokesFor(96))]);
    expect(b.under100).toMatchObject({ value: '98', date: '2026-10-08', course: 'Albert Park', roundId: 2 });
    expect(b.under90).toBeUndefined();
  });

  it('does not count a 9-hole round towards the under-100 milestones', () => {
    const nine = round(1, '2026-10-01', strokesFor(45, 9));
    expect(byKey([nine]).under100).toBeUndefined();
  });

  it('takes the first par, birdie and eagle from single holes', () => {
    const a = strokesFor(104);
    a[2] = 4; // par on hole 3
    const b = strokesFor(104);
    b[6] = 3; // birdie on hole 7
    const board = byKey([round(1, '2026-10-01', a), round(2, '2026-10-08', b)]);
    expect(board.firstPar).toMatchObject({ date: '2026-10-01', detail: 'Hole 3, par 4' });
    expect(board.firstBirdie).toMatchObject({ date: '2026-10-08', detail: 'Hole 7, par 4' });
    expect(board.firstEagle).toBeUndefined();
  });

  it('keeps the earlier round when a lowest score is tied', () => {
    const board = byKey([round(1, '2026-10-01', strokesFor(98)), round(2, '2026-10-08', strokesFor(98))]);
    expect(board.low18).toMatchObject({ value: '98', roundId: 1 });
  });

  it('records the lowest 9-hole score separately', () => {
    const board = byKey([round(1, '2026-10-01', strokesFor(48, 9)), round(2, '2026-10-08', strokesFor(46, 9))]);
    expect(board.low9).toMatchObject({ value: '46', roundId: 2 });
  });

  it('records fewest putts and most fairways over 18 holes', () => {
    const a = round(1, '2026-10-01', strokesFor(100));
    a.holes = a.holes.map((h, i) => ({ ...h, putts: i < 4 ? 1 : 2, tee: i < 6 ? 'fairway' : 'left' }));
    const b = round(2, '2026-10-08', strokesFor(100));
    const board = byKey([a, b]);
    expect(board.fewestPutts).toMatchObject({ value: '32', roundId: 1 });
    expect(board.mostFairways).toMatchObject({ value: '6', roundId: 1 });
  });

  it('records the lowest handicap from the handicap history', () => {
    const board = honourBoard([], [
      { date: '2026-10-01', index: 28.0 },
      { date: '2026-10-08', index: 26.4 },
      { date: '2026-10-15', index: 27.0 },
    ]);
    expect(board.find((h) => h.key === 'lowHandicap')).toMatchObject({ value: '26.4', date: '2026-10-08' });
  });
});

describe('new honours for a round just saved', () => {
  it('lists what the round earned', () => {
    const before = [round(1, '2026-10-01', strokesFor(104))];
    const saved = round(2, '2026-10-08', strokesFor(98));
    expect(newHonoursForRound([...before, saved], 2).map((h) => h.key).sort()).toEqual(['low18', 'under100']);
  });

  it('lists nothing when the round set no record', () => {
    const before = [round(1, '2026-10-01', strokesFor(96))];
    const saved = round(2, '2026-10-08', strokesFor(104));
    expect(newHonoursForRound([...before, saved], 2)).toEqual([]);
  });
});
