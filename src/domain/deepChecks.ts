import { CHECK_KEYS, type CheckKey } from '../ai/deepAnalysis/prompts';
import { benchmarkFor, type Benchmark } from './deepBenchmarks';
import { DRILLS } from './drills';
import type { MomentKey } from './keyMoments';
import type { DeepCoaching, DeepSwing, SeenNote } from './types';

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

const LIBRARY_IDS = [...DRILLS.map((d) => d.id), 'none'];
/** Structured outputs may change an enum value's capitals, so match without them (API docs, "Enum value casing"). */
const matchOf = <T extends string>(list: readonly T[], v: unknown): T | undefined =>
  typeof v === 'string' ? list.find((x) => x.toLowerCase() === v.toLowerCase()) : undefined;
const filled = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const fields = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/**
 * The word limits the coach prompt gives Claude (COACH_SCHEMA in prompts.ts). The prompt gives no number
 * for drill names and reps, so those two are ours. spec 12: the report is one A4 page, and the coaching
 * only fits if it keeps near these.
 */
export const COACH_WORD_LIMITS = {
  strongPoint: { title: 4, text: 25 },
  mainFix: { title: 5, text: 50 },
  drill: { name: 5, how: 25, reps: 8 },
  howToCheck: 30,
  seen: { title: 5, text: 30 },
} as const;

/**
 * Up to a fifth over a limit is let through, so a reply a word or two long doesn't cost a second paid
 * call. The report shrinks its coaching text to fit, down to a floor that this much text still fits at.
 */
const allowedWords = (limitWords: number): number => limitWords + Math.ceil(limitWords / 5);

const wordCount = (s: string): number => s.trim().split(/\s+/).length;

/** The app works on one fix at a time, so of the few notes kept, only one may be something to work on. */
const MAX_SEEN = 3;
const MAX_LATER = 1;
/** A measurement would look like the app's own, and only the app measures. Left and right are easily swapped for a left-hander, so notes say lead and trail. */
const NOT_IN_A_NOTE = /\d|°|%|\b(?:degrees?|(?:centi|milli)?met(?:re|er)s?|inch(?:es)?|per ?cent|left|right)\b/i;

/**
 * What Claude saw in the stills (upgrade design). The code can't check a note against a measurement, so
 * it keeps only the ones that name a still Claude was sent and stay inside the rules above, and drops the
 * rest. A note is an extra: a bad one never costs a second paid call.
 */
function seenNotes(raw: unknown, sent: readonly MomentKey[]): SeenNote[] {
  const kept: SeenNote[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (kept.length === MAX_SEEN) break;
    const { moment: m, kind: k, title, text } = fields(item);
    const moment = matchOf(sent, m);
    const kind = matchOf(['good', 'later'] as const, k);
    if (!moment || !kind || !filled(title) || !filled(text)) continue;
    if (wordCount(title) > allowedWords(COACH_WORD_LIMITS.seen.title) || wordCount(text) > allowedWords(COACH_WORD_LIMITS.seen.text)) continue;
    if (NOT_IN_A_NOTE.test(title) || NOT_IN_A_NOTE.test(text)) continue;
    if (kind === 'later' && kept.filter((n) => n.kind === 'later').length === MAX_LATER) continue;
    kept.push({ moment, kind, title, text });
  }
  return kept;
}

/**
 * spec 10: Claude's coaching is shown only when it holds together with the numbers: exactly 2
 * strong points on two different checks that passed; one main fix on a check that failed and isn't
 * low confidence (the hip checks, spec 6); exactly 3 drills, each from the library or "none"; and no
 * missing text. The problems are written for Claude, for the one retry. A passing reply comes back
 * as a clean copy holding only the fields the page shows.
 * `sent` is the key moments Claude was shown stills of; with none, nothing it says it saw is kept.
 */
export function validateCoaching(
  result: unknown,
  checks: CheckResults,
  sent: readonly MomentKey[] = [],
): { ok: true; coaching: DeepCoaching } | { ok: false; problems: string[] } {
  if (!result || typeof result !== 'object') return { ok: false, problems: ['the reply is not an object'] };
  const r = result as Record<string, unknown>;
  const problems: string[] = [];
  const L = COACH_WORD_LIMITS;
  const text = (v: unknown, name: string, limitWords?: number): string => {
    if (!filled(v)) {
      problems.push(`${name} is missing or empty`);
      return '';
    }
    const words = wordCount(v);
    if (limitWords !== undefined && words > allowedWords(limitWords)) problems.push(`${name} is ${words} words long (${limitWords} at most)`);
    return v;
  };

  const strong: DeepCoaching['strongPoints'] = [];
  if (!Array.isArray(r.strongPoints) || r.strongPoints.length !== 2) {
    problems.push(`there must be exactly 2 strong points, not ${Array.isArray(r.strongPoints) ? r.strongPoints.length : 0}`);
  } else {
    const keys = r.strongPoints.map((raw, i) => {
      const p = fields(raw);
      const key = matchOf(CHECK_KEYS, p.checkKey);
      if (!key) problems.push(`strong point ${i + 1} has an unknown check (${String(p.checkKey)})`);
      else if (!checks[key]) problems.push(`strong point ${i + 1} (${key}) is on a check that did not pass`);
      strong.push({
        checkKey: key ?? CHECK_KEYS[0],
        title: text(p.title, `strongPoints[${i}].title`, L.strongPoint.title),
        text: text(p.text, `strongPoints[${i}].text`, L.strongPoint.text),
      });
      return key;
    });
    if (keys[0] && keys[0] === keys[1]) problems.push(`both strong points are on the same check (${keys[0]})`);
  }

  const f = fields(r.mainFix);
  const fixKey = matchOf(CHECK_KEYS, f.checkKey);
  if (!fixKey) problems.push(`the main fix has an unknown check (${String(f.checkKey)})`);
  else if (checks[fixKey]) problems.push(`the main fix (${fixKey}) is on a check that passed`);
  else if (benchmarkFor(fixKey).confidence === 'low') problems.push(`the main fix (${fixKey}) is a low-confidence check`);
  const mainFix = { checkKey: fixKey ?? CHECK_KEYS[0], title: text(f.title, 'mainFix.title', L.mainFix.title), text: text(f.text, 'mainFix.text', L.mainFix.text) };

  const drills: DeepCoaching['drills'] = [];
  if (!Array.isArray(r.drills) || r.drills.length !== 3) {
    problems.push(`there must be exactly 3 drills, not ${Array.isArray(r.drills) ? r.drills.length : 0}`);
  } else {
    r.drills.forEach((raw, i) => {
      const d = fields(raw);
      const id = matchOf(LIBRARY_IDS, d.libraryDrillId);
      if (!id) problems.push(`drill ${i + 1} has an unknown library id (${String(d.libraryDrillId)})`);
      drills.push({
        name: text(d.name, `drills[${i}].name`, L.drill.name),
        how: text(d.how, `drills[${i}].how`, L.drill.how),
        reps: text(d.reps, `drills[${i}].reps`, L.drill.reps),
        libraryDrillId: id ?? 'none',
      });
    });
  }

  const howToCheck = text(r.howToCheck, 'howToCheck', L.howToCheck);
  const s = fields(r.styleMatch);
  const player = text(s.player, 'styleMatch.player');
  let why = '';
  if (typeof s.why !== 'string') problems.push('styleMatch.why is missing');
  else if (player.toLowerCase() !== 'none' && !filled(s.why)) problems.push('styleMatch.why is missing or empty');
  else why = s.why;

  if (problems.length > 0) return { ok: false, problems };
  const coaching: DeepCoaching = { strongPoints: strong, mainFix, drills, howToCheck, styleMatch: { player, why } };
  return { ok: true, coaching: sent.length > 0 ? { ...coaching, seen: seenNotes(r.seen, sent) } : coaching };
}

/**
 * spec 10's rules can't always be met: with no failed check there's nothing to fix, with fewer than
 * two passed checks there are no strong points, and the fix may never be a hip check. Then Claude
 * isn't asked (it would be paid for and thrown away), and the golfer is told why in plain words.
 */
export function coachingBlocker(checks: CheckResults): string | null {
  const failed = CHECK_KEYS.filter((k) => !checks[k]);
  if (failed.length === 0) return 'All nine checks passed, so there’s no one thing to fix. Film again soon to check it holds.';
  if (CHECK_KEYS.length - failed.length < 2) return 'Claude’s coaching starts from two checks you passed, and this swing passed fewer. Use the table above for now.';
  if (failed.every((k) => benchmarkFor(k).confidence === 'low')) return 'Only the hip checks are left to work on, and they’re too rough from a phone video to build a fix on.';
  return null;
}
