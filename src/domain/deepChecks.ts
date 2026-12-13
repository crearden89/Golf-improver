import { CHECK_KEYS, type CheckKey } from '../ai/deepAnalysis/prompts';
import { benchmarkFor, type Benchmark } from './deepBenchmarks';
import type { DeepSwing } from './types';

/** The golfer's number for each check, in the check's unit. */
export type CheckValues = Record<CheckKey, number>;
export type CheckResults = Record<CheckKey, boolean>;

/** spec 7: pass when min ≤ value ≤ max. */
export function passesRule(b: Benchmark, value: number): boolean {
  return (b.min === undefined || value >= b.min) && (b.max === undefined || value <= b.max);
}

export function judgeChecks(values: CheckValues): CheckResults {
  return Object.fromEntries(CHECK_KEYS.map((k) => [k, passesRule(benchmarkFor(k), values[k])])) as CheckResults;
}

/** spec 7: the score is the checks passed, out of 9. */
export function countPassed(results: CheckResults): number {
  return CHECK_KEYS.filter((k) => results[k]).length;
}

function withUnit(b: Benchmark, x: number): string {
  if (b.unit === 'deg') return `${x}°`;
  if (b.unit === 'cm') return `${x} cm`;
  if (b.unit === 's') return `${x} s`;
  return `${x}`;
}

/** The pass rule in words, without ≤ or ≥, for the table and the report. */
export function ruleText(key: CheckKey): string {
  const b = benchmarkFor(key);
  const ratio = b.unit === 'ratio' ? ' to 1' : '';
  if (b.min !== undefined && b.max !== undefined) return `${withUnit(b, b.min)} to ${withUnit(b, b.max)}${ratio}`;
  if (b.max !== undefined) return `${withUnit(b, b.max)}${ratio} or less`;
  return `${withUnit(b, b.min ?? 0)}${ratio} or more`;
}

/** The golfer's number in plain words, e.g. "2.07 s", "1.9 to 1", "stood up 8°". */
export function formatValue(key: CheckKey, value: number): string {
  const deg = Math.round(Math.abs(value));
  switch (key) {
    case 'headSteady':
      return `${value.toFixed(1)} cm`;
    case 'backswingTime':
    case 'downswingTime':
      return `${value.toFixed(2)} s`;
    case 'tempo':
      return `${value.toFixed(1)} to 1`;
    case 'trailKneeLoads':
      if (deg === 0) return 'about the same';
      return value > 0 ? `${deg}° straighter` : `${deg}° more bent`;
    case 'postureHeld':
      if (deg === 0) return 'stayed bent';
      return value > 0 ? `stood up ${deg}°` : `bent ${deg}° more`;
    default:
      return `${Math.round(value)}°`;
  }
}

/** How far a value sits from the rule, so differences in seconds and degrees can be compared. */
function ruleScale(b: Benchmark): number {
  if (b.min !== undefined && b.max !== undefined) return (b.min + b.max) / 2;
  return Math.abs(b.max ?? b.min ?? 1) || 1;
}

/**
 * spec 6.9: best = most checks passed, ties broken by the tempo closest to 3.0; worst = the
 * reverse. Returns positions in the list, or null for a single swing (no best or worst shown).
 */
export function rankSwings(swings: { values: CheckValues; checks: CheckResults }[]): { best: number; worst: number } | null {
  if (swings.length < 2) return null;
  const order = swings
    .map((s, i) => ({ i, passed: countPassed(s.checks), tempoGap: Math.abs(s.values.tempo - 3) }))
    .sort((a, b) => b.passed - a.passed || a.tempoGap - b.tempoGap || a.i - b.i);
  return { best: order[0].i, worst: order[order.length - 1].i };
}

const short = (key: CheckKey, x: number): string => {
  if (key === 'backswingTime' || key === 'downswingTime') return `${x.toFixed(1)} s`;
  if (key === 'tempo') return `${x.toFixed(1)} to 1`;
  if (key === 'headSteady') return `${x.toFixed(1)} cm`;
  return `${Math.round(x)}°`;
};

const DIFFERENCE_LINE: Record<CheckKey, (b: string, w: string) => string> = {
  setupBend: (b, w) => `you bent over ${b} at the start of your best swing and ${w} in your worst.`,
  headSteady: (b, w) => `your head moved ${b} in your best swing and ${w} in your worst.`,
  trailKneeLoads: (b, w) => `your back knee straightened ${b} in your best swing and ${w} in your worst.`,
  backswingTime: (b, w) => `your best swing went back in ${b}, your worst in ${w}.`,
  downswingTime: (b, w) => `your best swing came down in ${b}, your worst in ${w}.`,
  tempo: (b, w) => `your best swing had a rhythm of ${b}, your worst ${w}.`,
  postureHeld: (b, w) => `you stood up ${b} in your best swing and ${w} in your worst.`,
  hipTurnBack: (b, w) => `your hips turned ${b} going back in your best swing and ${w} in your worst.`,
  hipsOpenAtImpact: (b, w) => `your hips were ${b} open at impact in your best swing and ${w} in your worst.`,
};

/**
 * spec 6.9: one line from the check that differs most between the best and worst swing, first by
 * pass or fail, then by size. Hip checks are rough, so they come last on a tie.
 */
export function whatsDifferent(best: CheckValues, worst: CheckValues): string {
  const pick = CHECK_KEYS.map((key) => {
    const b = benchmarkFor(key);
    return {
      key,
      flips: passesRule(b, best[key]) !== passesRule(b, worst[key]),
      firm: b.confidence === 'normal',
      size: Math.abs(best[key] - worst[key]) / ruleScale(b),
    };
  }).sort((x, y) => Number(y.flips) - Number(x.flips) || Number(y.firm) - Number(x.firm) || y.size - x.size)[0];
  return `What’s different: ${DIFFERENCE_LINE[pick.key](short(pick.key, best[pick.key]), short(pick.key, worst[pick.key]))}`;
}

/**
 * The timing chart in words (spec 12): the rhythm against the pros' 3 to 1, in whole numbers, as
 * the session's report put it ("Pros swing down 3 times faster … You swing down 2 times faster").
 */
export function timingCaption(tempo: number): string {
  const pros = 'Pros swing down 3 times faster than they swing back.';
  if (tempo < 1) return `${pros} You swing down more slowly than you swing back.`;
  const times = Math.round(tempo);
  if (times <= 1) return `${pros} You swing down at about the same speed as you swing back.`;
  const likeAPro = passesRule(benchmarkFor('tempo'), tempo) ? ', like a pro' : '';
  return `${pros} You swing down about ${times} times faster${likeAPro}.`;
}

/**
 * What was rough in this swing's measuring, in plain words for the results page (spec 4, 5.1 and
 * 5.5). Hip turn is always rough and is tagged in the table instead.
 */
export function roughNotes(swing: Pick<DeepSwing, 'impactSource' | 'confidence'>): string[] {
  const notes: string[] = [];
  if (swing.impactSource === 'audio') notes.push('Impact is timed from the strike sound, because the ball wasn’t followed off the mat.');
  else if (swing.impactSource === 'pose') notes.push('Impact is timed from your body, because there was no ball or strike sound to go by.');
  else if (swing.confidence.impact === 'low') notes.push('The strike sound and the ball disagreed, so impact may be a frame or two out.');
  if (swing.confidence.scale === 'low') notes.push('Two ways of measuring your size on the video disagreed, so the centimetres are rough.');
  if (swing.confidence.level === 'low') notes.push('We couldn’t find the grass line to level the picture, so the angles are rough.');
  return notes;
}
