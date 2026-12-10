import type { FocusArea, Round, StageId } from './types';
import { GIR_TARGET, getStage } from './stages';
import { newestFirst, per18, roundStats, type RoundStats } from './stats';

export const FOCUS_LABEL: Record<FocusArea, string> = {
  teeShot: 'Tee shots',
  shortGame: 'Chipping and pitching',
  putting: 'Putting',
  bunker: 'Bunker shots',
  approach: 'Approach shots',
  strategy: 'Course strategy (blow-up holes)',
};

export const FOCUS_WHY: Record<FocusArea, string> = {
  teeShot: 'Penalties and trouble off the tee',
  shortGame: 'Extra chips before reaching the green',
  putting: 'Putts beyond two per hole',
  bunker: 'Extra shots to get out of bunkers',
  approach: 'Greens missed compared with the target',
  strategy: 'Strokes beyond double bogey',
};

/** The coaching line for the #1 leak: "Costing you about 4.2 shots a round. Get it to 2 and 100 falls." */
export function leakLine(actual: number, target: number, stageTarget: number): string {
  const n = (x: number) => String(Math.round(x * 10) / 10);
  return `Costing you about ${n(actual)} shots a round. Get it to ${n(target)} and ${stageTarget} falls.`;
}

/** Estimated shots leaked per 18 holes in each area for one round. */
export function leaksForRound(s: RoundStats, stage: StageId): Record<FocusArea, number> {
  const k = (v: number) => per18(v, s.holesPlayed);
  return {
    teeShot: k(s.teePenaltyHoles * 1 + s.teeTroubleHoles * 0.5),
    putting: k(s.extraPutts),
    shortGame: k(s.extraChips),
    bunker: k(s.extraBunkerShots),
    strategy: k(s.strokesBeyondDouble),
    approach: Math.max(0, GIR_TARGET[stage] - k(s.gir)) * 0.5,
  };
}

export interface LeakRow {
  area: FocusArea;
  actual: number; // avg shots leaked per 18
  target: number; // acceptable leak at this stage
  gap: number; // actual - target
}

export const LEAK_WINDOW = 5;

/**
 * Rank the areas costing the most shots compared with what's acceptable at this stage.
 * Uses the last 5 rounds (9-hole rounds scaled to 18).
 */
export function rankLeaks(rounds: Round[], stage: StageId): LeakRow[] {
  const recent = newestFirst(rounds).slice(0, LEAK_WINDOW);
  const st = getStage(stage);
  if (recent.length === 0) return [];
  const sums: Record<FocusArea, number> = { teeShot: 0, putting: 0, shortGame: 0, bunker: 0, strategy: 0, approach: 0 };
  for (const r of recent) {
    const l = leaksForRound(roundStats(r), stage);
    for (const a of st.areas) sums[a] += l[a];
  }
  return st.areas
    .map((area) => {
      const actual = sums[area] / recent.length;
      const target = st.leakTargets[area];
      return { area, actual: round1(actual), target, gap: round1(actual - target) };
    })
    .sort((a, b) => b.gap - a.gap || b.actual - a.actual);
}

export interface FocusChoice {
  primary: FocusArea;
  secondary?: FocusArea;
  rows: LeakRow[];
  basedOn: 'rounds' | 'selfReport';
}

/** #1 leak, plus a 2nd only when it's also clearly over target. */
export function chooseFocus(rounds: Round[], stage: StageId, selfReported: FocusArea): FocusChoice {
  const rows = rankLeaks(rounds, stage);
  if (rows.length === 0) return { primary: selfReported, rows, basedOn: 'selfReport' };
  const [first, second] = rows;
  return {
    primary: first.area,
    secondary: second && second.gap >= 1 ? second.area : undefined,
    rows,
    basedOn: 'rounds',
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
