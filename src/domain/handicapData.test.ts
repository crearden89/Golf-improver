import { describe, expect, it } from 'vitest';
import { handicapInputs, validStrokeIndex } from './handicapData';
import type { Course, HoleEntry, PastScore, Round } from './types';

const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]; // front 36, back 36
const SI = [7, 1, 15, 3, 11, 5, 17, 9, 13, 8, 2, 16, 4, 12, 6, 18, 10, 14];

function course(extra: Partial<Course> = {}): Course {
  return { id: 1, name: 'Albert Park', pars: PARS, scratchRating: 70.5, slopeRating: 125, strokeIndex: SI, ...extra };
}

function holes(nums: number[]): HoleEntry[] {
  return nums.map((n) => ({ hole: n, par: PARS[n - 1], strokes: PARS[n - 1] + 1, putts: 2, tee: 'fairway', penalties: 0, chips: 0, bunkerShots: 0 }));
}
const ALL = Array.from({ length: 18 }, (_, i) => i + 1);
const FRONT = ALL.slice(0, 9);
const BACK = ALL.slice(9);

function round(id: number, nums: number[], extra: Partial<Round> = {}): Round {
  return { id, date: '2026-11-01', courseId: 1, courseName: 'Albert Park', holes: holes(nums), ...extra };
}

describe('stroke index check', () => {
  it('accepts 18 holes numbered 1 to 18 once each', () => {
    expect(validStrokeIndex(SI)).toBe(true);
  });
  it('rejects repeats or gaps', () => {
    expect(validStrokeIndex([...SI.slice(0, 17), 7])).toBe(false);
    expect(validStrokeIndex(SI.slice(0, 9))).toBe(false);
  });
});

describe('handicap inputs from rounds and past scores', () => {
  it('turns an 18-hole round at a rated course into a score with hole-by-hole detail', () => {
    const { inputs, missing } = handicapInputs([round(5, ALL)], [], [course()]);
    expect(missing).toEqual([]);
    expect(inputs[0]).toMatchObject({ id: 'r5', holes: 18, scratch: 70.5, slope: 125, par: 72, label: 'Albert Park' });
    expect(inputs[0].holeScores?.[1]).toEqual({ hole: 2, par: 4, strokes: 5, si: 1 });
  });

  it('uses half the Scratch Rating and the same Slope for a front nine', () => {
    const { inputs } = handicapInputs([round(6, FRONT)], [], [course()]);
    expect(inputs[0]).toMatchObject({ holes: 9, scratch: 35.3, slope: 125, par: 36 });
    expect(inputs[0].holeScores?.map((h) => h.si)).toEqual(SI.slice(0, 9));
  });

  it('takes the back nine’s stroke indexes for a back nine', () => {
    const { inputs } = handicapInputs([round(7, BACK)], [], [course()]);
    expect(inputs[0].holeScores?.map((h) => h.si)).toEqual(SI.slice(9));
  });

  it('leaves out rounds at courses with no ratings and lists them', () => {
    const { inputs, missing } = handicapInputs([round(8, ALL), round(9, ALL)], [], [course({ scratchRating: undefined })]);
    expect(inputs).toEqual([]);
    expect(missing).toEqual([{ courseId: 1, courseName: 'Albert Park', count: 2 }]);
  });

  it('sends no stroke index when the course has none', () => {
    const { inputs } = handicapInputs([round(10, ALL)], [], [course({ strokeIndex: undefined })]);
    expect(inputs[0].holeScores?.[0]).toEqual({ hole: 1, par: 4, strokes: 5 });
  });

  it('turns a past score into a total with the right ratings', () => {
    const past: PastScore[] = [
      { id: 1, date: '2026-09-01', courseId: 1, courseName: 'Albert Park', holes: 18, score: 101 },
      { id: 2, date: '2026-09-08', courseId: 1, courseName: 'Albert Park', holes: 9, nine: 'back', score: 50 },
    ];
    const { inputs } = handicapInputs([], past, [course()]);
    expect(inputs[0]).toMatchObject({ id: 's1', holes: 18, total: 101, scratch: 70.5, slope: 125, par: 72 });
    expect(inputs[1]).toMatchObject({ id: 's2', holes: 9, total: 50, scratch: 35.3, par: 36 });
  });

  it('finds the course by name when there is no course id', () => {
    const { inputs } = handicapInputs([round(11, ALL, { courseId: undefined, courseName: 'albert park ' })], [], [course()]);
    expect(inputs).toHaveLength(1);
  });
});
