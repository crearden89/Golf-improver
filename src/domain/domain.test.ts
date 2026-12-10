import { describe, expect, it } from 'vitest';
import { describeFlight, renderText, sides } from './handedness';
import { roundStats } from './stats';
import { gateStatus, nextStage, stageForTypicalScore } from './stages';
import { chooseFocus, leakLine, rankLeaks } from './focus';
import { buildWeekPlan, capacityMinutes, commitmentKept, isoWeek, plannedMinutes, weekStartOf, BUSY_SLOTS } from './planner';
import { DRILLS, getDrill } from './drills';
import { evenFrameTimes, fitWithin } from '../ai/frameTimes';
import type { HoleEntry, Round, Slot } from './types';

const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]; // par 72

function hole(i: number, over: number, extra: Partial<HoleEntry> = {}): HoleEntry {
  const par = PARS[i];
  return {
    hole: i + 1,
    par,
    strokes: par + over,
    putts: 2,
    tee: par === 3 ? 'na' : 'fairway',
    penalties: 0,
    chips: 1,
    bunkerShots: 0,
    ...extra,
  };
}

/** A round where every hole is `over` strokes over par, with overrides per hole. */
function round(date: string, over: number, overrides: Record<number, Partial<HoleEntry>> = {}, holes = 18): Round {
  return {
    date,
    courseName: 'Test',
    holes: Array.from({ length: holes }, (_, i) => hole(i, over, overrides[i])),
  };
}

function scoreRound(date: string, score: number): Round {
  // 18 holes, distribute strokes over par 72
  const over = score - 72;
  const base = Math.floor(over / 18);
  const extra = over - base * 18;
  return {
    date,
    courseName: 'Test',
    holes: Array.from({ length: 18 }, (_, i) => hole(i, base + (i < extra ? 1 : 0))),
  };
}

describe('handedness', () => {
  it('mirrors directions for a left-hander', () => {
    expect(sides('left')).toEqual({ leadSide: 'right', trailSide: 'left', sliceSide: 'left', hookSide: 'right' });
    expect(sides('right').sliceSide).toBe('right');
  });
  it('renders tokens', () => {
    expect(renderText('aim {leadSide} of target; slice goes {sliceSide}', 'left')).toBe('aim right of target; slice goes left');
  });
  it('names a lefty slice correctly', () => {
    // Lefty: starts left = push, curves left = slice; starts right = pull.
    expect(describeFlight('left', 'left', 'left')).toContain('push side');
    expect(describeFlight('left', 'left', 'left')).toContain('slice/fade');
    expect(describeFlight('left', 'right', 'left')).toContain('pull side');
    expect(describeFlight('left', 'left', 'right')).toContain('hook/draw');
  });
  it('every drill token is known', () => {
    for (const d of DRILLS) {
      for (const s of d.steps) expect(renderText(s, 'left')).not.toMatch(/\{\w+\}/);
    }
  });
});

describe('round stats', () => {
  it('counts 3-putts, penalties, triples and GIR', () => {
    const r = round('2026-12-01', 1, {
      0: { putts: 3, strokes: 7 }, // triple on a par 4 with a 3-putt
      1: { tee: 'penalty', penalties: 1, strokes: 6 },
      2: { chips: 0, putts: 2, strokes: 3 }, // par 3 GIR par
    });
    const s = roundStats(r);
    expect(s.threePutts).toBe(1);
    expect(s.penalties).toBe(1);
    expect(s.teePenaltyHoles).toBe(1);
    expect(s.triplePlus).toBe(1);
    expect(s.strokesBeyondDouble).toBe(1);
    expect(s.gir).toBe(1);
    expect(s.teeShots).toBe(14);
  });
});

describe('stage gate', () => {
  it('starts at the right stage from a typical score', () => {
    expect(stageForTypicalScore(104)).toBe(1);
    expect(stageForTypicalScore(95)).toBe(2);
  });
  it('needs 3 of the last 5 full rounds under target', () => {
    const rounds = [
      scoreRound('2026-11-01', 98),
      scoreRound('2026-11-08', 104),
      scoreRound('2026-11-15', 97),
      scoreRound('2026-11-22', 103),
    ];
    expect(gateStatus(rounds, 1).under).toBe(2);
    expect(nextStage(rounds, 1)).toBe(1);
    rounds.push(scoreRound('2026-11-29', 99));
    expect(gateStatus(rounds, 1).passed).toBe(true);
    expect(nextStage(rounds, 1)).toBe(2);
  });
  it('ignores 9-hole rounds for the gate', () => {
    const nines = [1, 2, 3].map((d) => round(`2026-11-0${d}`, 0, {}, 9));
    expect(gateStatus(nines, 1).window).toHaveLength(0);
    expect(nextStage(nines, 1)).toBe(1);
  });
  it('only looks at the last 5 full rounds', () => {
    const rounds = [
      scoreRound('2026-10-01', 95),
      scoreRound('2026-10-02', 95),
      scoreRound('2026-10-03', 95),
      ...[4, 5, 6, 7, 8].map((d) => scoreRound(`2026-10-0${d}`, 105)),
    ];
    expect(gateStatus(rounds, 1).under).toBe(0);
  });
  it('never demotes', () => {
    expect(nextStage([scoreRound('2026-11-01', 110)], 2)).toBe(2);
  });
});

describe('leak engine', () => {
  it('ranks 3-putts first when putting is the big leak', () => {
    const many3 = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [i, { putts: 3 }]));
    const rounds = [round('2026-11-01', 1, many3), round('2026-11-08', 1, many3)];
    const rows = rankLeaks(rounds, 1);
    expect(rows[0].area).toBe('putting');
    expect(rows[0].actual).toBe(6);
  });
  it('ranks tee shots first with lots of penalties', () => {
    const pens = Object.fromEntries([0, 1, 3, 4, 5, 7].map((i) => [i, { tee: 'penalty' as const, penalties: 1 }]));
    const c = chooseFocus([round('2026-11-01', 2, pens)], 1, 'putting');
    expect(c.primary).toBe('teeShot');
    expect(c.basedOn).toBe('rounds');
  });
  it('uses the self-reported leak before any rounds', () => {
    expect(chooseFocus([], 1, 'shortGame')).toMatchObject({ primary: 'shortGame', basedOn: 'selfReport' });
  });
  it('scales 9-hole rounds to 18', () => {
    const r = round('2026-11-01', 1, { 0: { putts: 3 } }, 9);
    expect(rankLeaks([r], 1).find((x) => x.area === 'putting')!.actual).toBe(2);
  });
});

describe('planner', () => {
  const slots: Slot[] = [
    { day: 0, location: 'home', minutes: 10 },
    { day: 2, location: 'range', minutes: 30 },
    { day: 4, location: 'home', minutes: 5 },
    { day: 5, location: 'shortGame', minutes: 20 },
    { day: 6, location: 'course', minutes: 240 },
  ];
  for (const focus of ['putting', 'shortGame', 'teeShot', 'bunker', 'approach', 'strategy'] as const) {
    it(`never exceeds the stated minutes (focus ${focus})`, () => {
      const p = buildWeekPlan({ weekStart: '2026-12-07', slots, stage: 1, focus, busy: false });
      expect(plannedMinutes(p)).toBeLessThanOrEqual(capacityMinutes(slots));
      for (const s of p.sessions) {
        const slot = slots.find((x) => x.day === s.day && x.location === s.location)!;
        expect(s.minutes).toBeLessThanOrEqual(slot.minutes);
        expect(getDrill(s.drillId)!.minMinutes).toBeLessThanOrEqual(s.minutes);
        expect(getDrill(s.drillId)!.locations).toContain(s.location);
      }
    });
  }
  it('targets the focus where a drill exists', () => {
    const p = buildWeekPlan({ weekStart: '2026-12-07', slots, stage: 1, focus: 'putting', busy: false });
    const home10 = p.sessions.find((s) => s.day === 0)!;
    expect(home10.focus).toBe('putting');
  });
  it('busy week is three 10-minute home sessions', () => {
    const p = buildWeekPlan({ weekStart: '2026-12-07', slots, stage: 1, focus: 'teeShot', busy: true });
    expect(p.sessions).toHaveLength(3);
    expect(plannedMinutes(p)).toBe(30);
    expect(p.sessions.every((s) => s.location === 'home')).toBe(true);
    expect(BUSY_SLOTS).toHaveLength(3);
  });
  it('puts a drill from a swing review into a matching slot', () => {
    const p = buildWeekPlan({ weekStart: '2026-12-07', slots, stage: 1, focus: 'putting', busy: false, extraDrillIds: ['strike-towel'] });
    expect(p.sessions.find((s) => s.location === 'range')!.drillId).toBe('strike-towel');
  });
  it('computes commitment kept', () => {
    const p = buildWeekPlan({ weekStart: '2026-12-07', slots, stage: 1, focus: 'putting', busy: false });
    p.sessions[0].done = true;
    expect(commitmentKept([p])).toBe(Math.round((1 / p.sessions.length) * 100));
    expect(commitmentKept([])).toBeNull();
  });
  it('week starts on Monday', () => {
    expect(weekStartOf(new Date(2026, 11, 9))).toBe('2026-12-07'); // Wed 9 Dec 2026
    expect(weekStartOf(new Date(2026, 11, 13))).toBe('2026-12-07'); // Sun
    expect(weekStartOf(new Date(2026, 11, 14))).toBe('2026-12-14'); // Mon
  });
});

describe('coaching line', () => {
  it('says what the leak costs and what getting it to target does', () => {
    expect(leakLine(4.24, 2, 100)).toBe('Costing you about 4.2 shots a round. Get it to 2 and 100 falls.');
    expect(leakLine(3, 1.5, 90)).toBe('Costing you about 3 shots a round. Get it to 1.5 and 90 falls.');
  });
});

describe('week number', () => {
  it('numbers weeks the ISO way, Monday to Sunday, for the running head', () => {
    expect(isoWeek(new Date(2026, 11, 10))).toBe(50); // Thu 10/12/2026
    expect(isoWeek(new Date(2025, 11, 29))).toBe(1); // Mon 29/12/2025 starts week 1 of 2026
    expect(isoWeek(new Date(2026, 11, 31))).toBe(53); // 2026 has 53 weeks
    expect(isoWeek(new Date(2027, 0, 3))).toBe(53); // Sun 03/01/2027 still in week 53
    expect(isoWeek(new Date(2027, 0, 4))).toBe(1);
  });
});

describe('frame maths', () => {
  it('spreads frames evenly', () => {
    expect(evenFrameTimes(0, 8, 4)).toEqual([1, 3, 5, 7]);
    expect(evenFrameTimes(2, 2, 8)).toEqual([2]);
  });
  it('fits frames within 768 px', () => {
    expect(fitWithin(1920, 1080, 768)).toEqual({ width: 768, height: 432 });
    expect(fitWithin(500, 400, 768)).toEqual({ width: 500, height: 400 });
  });
});
