import type { FocusArea, Round, StageId } from './types';
import { avgPct, avgPer18, isFullRound, newestFirst, roundStats } from './stats';

export interface Benchmark {
  key: string;
  label: string;
  /** 'max' = stay at or under target; 'min' = reach at least target */
  direction: 'max' | 'min';
  target: number;
  unit: 'perRound' | 'pct';
  focus: FocusArea;
  value: (recent: Round[]) => number | null;
}

export interface Stage {
  id: StageId;
  name: string;
  target: number; // score to beat
  summary: string;
  strategy: string[];
  benchmarks: Benchmark[];
  /** Target shots leaked per 18 holes by area at this level. Used by the leak engine. */
  leakTargets: Record<FocusArea, number>;
  /** Areas the leak engine considers at this stage. */
  areas: FocusArea[];
}

const penalties = (t: number): Benchmark => ({
  key: 'penalties',
  label: 'Penalty strokes',
  direction: 'max',
  target: t,
  unit: 'perRound',
  focus: 'teeShot',
  value: (r) => avgPer18(r, (s) => s.penalties),
});
const threePutts = (t: number): Benchmark => ({
  key: 'threePutts',
  label: '3-putts',
  direction: 'max',
  target: t,
  unit: 'perRound',
  focus: 'putting',
  value: (r) => avgPer18(r, (s) => s.threePutts),
});
const triples = (t: number): Benchmark => ({
  key: 'triplePlus',
  label: 'Triple bogey or worse',
  direction: 'max',
  target: t,
  unit: 'perRound',
  focus: 'strategy',
  value: (r) => avgPer18(r, (s) => s.triplePlus),
});
const chipOn = (t: number): Benchmark => ({
  key: 'chipOn',
  label: 'On the green with one chip',
  direction: 'min',
  target: t,
  unit: 'pct',
  focus: 'shortGame',
  value: (r) => avgPct(r, (s) => s.chipOnInOne, (s) => s.chipHoles),
});
const bunkerOut = (t: number): Benchmark => ({
  key: 'bunkerOut',
  label: 'Out of the bunker first time',
  direction: 'min',
  target: t,
  unit: 'pct',
  focus: 'bunker',
  value: (r) => avgPct(r, (s) => s.bunkerOutFirst, (s) => s.bunkerHoles),
});
const teeInPlay = (t: number): Benchmark => ({
  key: 'teeInPlay',
  label: 'Tee shot in play',
  direction: 'min',
  target: t,
  unit: 'pct',
  focus: 'teeShot',
  value: (r) => avgPct(r, (s) => s.teeInPlay, (s) => s.teeShots),
});
const putts = (t: number): Benchmark => ({
  key: 'putts',
  label: 'Putts',
  direction: 'max',
  target: t,
  unit: 'perRound',
  focus: 'putting',
  value: (r) => avgPer18(r, (s) => s.putts),
});
const doubles = (t: number): Benchmark => ({
  key: 'doubles',
  label: 'Double bogeys',
  direction: 'max',
  target: t,
  unit: 'perRound',
  focus: 'strategy',
  value: (r) => avgPer18(r, (s) => s.doubles),
});
const upDown = (t: number): Benchmark => ({
  key: 'upDown',
  label: 'Up-and-down when you miss the green',
  direction: 'min',
  target: t,
  unit: 'pct',
  focus: 'shortGame',
  value: (r) => avgPct(r, (s) => s.upDowns, (s) => s.upDownChances),
});
const gir = (t: number): Benchmark => ({
  key: 'gir',
  label: 'Greens in regulation',
  direction: 'min',
  target: t,
  unit: 'perRound',
  focus: 'approach',
  value: (r) => avgPer18(r, (s) => s.gir),
});

export const STAGES: Stage[] = [
  {
    id: 1,
    name: 'Break 100',
    target: 100,
    summary: 'Stop the big numbers. Bogey is your par: 18 bogeys is 90, so you have room for a few doubles.',
    strategy: [
      'Bogey is your par on every hole. A bogey is a good score.',
      'Off the tee, hit the club you hit straightest (often a hybrid or 5-wood), not the longest.',
      'In trouble? Chip out sideways to the fairway. One shot lost beats three.',
      'Aim at the middle of every green, never the flag.',
      'From off the green, get it on in one, then two putts.',
    ],
    benchmarks: [penalties(2), threePutts(2), triples(3), chipOn(50), bunkerOut(60)],
    leakTargets: { teeShot: 2, putting: 2, shortGame: 3, bunker: 1, strategy: 3, approach: 0 },
    areas: ['teeShot', 'putting', 'shortGame', 'bunker', 'strategy'],
  },
  {
    id: 2,
    name: 'Break 90',
    target: 90,
    summary: 'Keep the ball in play, cut doubles and start getting up and down.',
    strategy: [
      'Know your carry distance in metres for every club, and use it, not your best-ever shot.',
      'Driver only where there is room. Otherwise, the straightest club.',
      'Two-putt everything from outside 6 m: the first putt only has to finish inside 1 m.',
      'Missing the green on the fat side is fine. Short-siding yourself is not.',
    ],
    benchmarks: [teeInPlay(70), putts(34), doubles(4), upDown(25), penalties(1)],
    leakTargets: { teeShot: 1.5, putting: 1, shortGame: 1.5, bunker: 0.5, strategy: 1, approach: 0 },
    areas: ['teeShot', 'putting', 'shortGame', 'bunker', 'strategy', 'approach'],
  },
  {
    id: 3,
    name: 'Break 80',
    target: 80,
    summary: 'Hit more greens and save par when you miss.',
    strategy: [
      'Same pre-shot routine on every shot.',
      'Par 5s: plan backwards from your favourite wedge distance.',
      'Attack flags only with a wedge in hand; otherwise centre of the green.',
    ],
    benchmarks: [gir(7), putts(32), upDown(40), penalties(1), teeInPlay(80)],
    leakTargets: { teeShot: 0.75, putting: 0.5, shortGame: 0.75, bunker: 0.25, strategy: 0.3, approach: 0 },
    areas: ['teeShot', 'putting', 'shortGame', 'bunker', 'strategy', 'approach'],
  },
  {
    id: 4,
    name: 'Break 75',
    target: 75,
    summary: 'Low single figures: refine the weakest part of your game.',
    strategy: ['Track every area and work on the one that costs you most.', 'Practise under pressure: games with consequences.'],
    benchmarks: [gir(10), putts(30), upDown(55), penalties(0.5), teeInPlay(85)],
    leakTargets: { teeShot: 0.5, putting: 0.3, shortGame: 0.4, bunker: 0.2, strategy: 0.1, approach: 0 },
    areas: ['teeShot', 'putting', 'shortGame', 'bunker', 'strategy', 'approach'],
  },
];

/** Greens-in-regulation target per stage, used for the approach leak. */
export const GIR_TARGET: Record<StageId, number> = { 1: 0, 2: 3, 3: 7, 4: 10 };

export function getStage(id: StageId): Stage {
  return STAGES[id - 1];
}

export function stageForTypicalScore(score: number): StageId {
  if (score >= 100) return 1;
  if (score >= 90) return 2;
  if (score >= 80) return 3;
  return 4;
}

export const GATE_WINDOW = 5;
export const GATE_NEEDED = 3;

export interface GateStatus {
  window: number[]; // last full-round scores, newest first
  under: number; // how many are under target
  needed: number;
  passed: boolean;
}

/** Promotion gate: 3 of the last 5 full 18-hole rounds under the stage target. */
export function gateStatus(rounds: Round[], stage: StageId): GateStatus {
  const target = getStage(stage).target;
  const full = newestFirst(rounds).filter(isFullRound).slice(0, GATE_WINDOW);
  const scores = full.map((r) => roundStats(r).score);
  const under = scores.filter((s) => s < target).length;
  return { window: scores, under, needed: GATE_NEEDED, passed: under >= GATE_NEEDED };
}

/** New stage after a round is saved. Never goes down; can move up more than one level. */
export function nextStage(rounds: Round[], current: StageId): StageId {
  let stage = current;
  while (stage < 4 && gateStatus(rounds, stage).passed) {
    stage = (stage + 1) as StageId;
  }
  return stage;
}

export function benchmarkMet(b: Benchmark, value: number | null): boolean | null {
  if (value === null) return null;
  return b.direction === 'max' ? value <= b.target : value >= b.target;
}
