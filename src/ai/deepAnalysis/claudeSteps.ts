/**
 * The steps that ask Claude (spec "Pipeline": 4, marking the club, and 6, writing the coaching).
 * They run after the phone's own steps, so a failure here never loses the phone's work: the step
 * is saved as pending with the reason, and can be run again without tracking the body again
 * (spec "User flow" 2 and "Errors and edge cases").
 */
import type { ClaudeStep, ClubPath, DeepAnalysis, DeepCoaching, DeepSwing } from '../../domain/types';
import type { CoachWritten } from './coachWriter';
import { checkValues } from '../../domain/deepMetrics';
import { coachingBlocker, rankSwings } from '../../domain/deepChecks';
import { ChargedError, ReviewError, costCents, type Spent } from '../reviewMeta';

export interface ClubFound extends Spent {
  clubPath: ClubPath;
}

export const PENDING_STEP = { status: 'pending', model: null, inputTokens: 0, outputTokens: 0 } as const;

/** spec 6.9: the swing the Claude steps look at, the best one when a clip has several. */
export function bestSwingIndex(swings: DeepSwing[]): number {
  return rankSwings(swings.map((s) => ({ values: checkValues(s.metrics), checks: s.checks })))?.best ?? 0;
}

const isCancel = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const reason = (e: unknown) => (e instanceof ReviewError ? e.message : `Something went wrong: ${e instanceof Error ? e.message : String(e)}`);
/** A step that didn't finish: saved for later with the reason, and with its cost if Claude charged for it. */
function waiting(e: unknown): { step: ClaudeStep; costCents: number } {
  const spent = e instanceof ChargedError ? e.spent : null;
  return { step: { ...PENDING_STEP, ...spent, message: reason(e) }, costCents: spent ? costCents(spent.inputTokens, spent.outputTokens) : 0 };
}

/**
 * Step 4 (spec 8): Claude marks the clubhead on the best swing, the one the coaching is written
 * for (spec 6.9), so each analysis makes one marking call however many swings the clip has (spec
 * "Cost and time"). With no key or no internet it waits for Finish when online.
 */
export async function markClub({
  swings,
  apiKey,
  online,
  locate,
}: {
  swings: DeepSwing[];
  apiKey: string | null;
  online: boolean;
  locate(swing: DeepSwing, apiKey: string): Promise<ClubFound>;
}): Promise<{ swings: DeepSwing[]; club: ClaudeStep; costCents: number }> {
  if (!apiKey || !online || swings.length === 0) return { swings, club: { ...PENDING_STEP }, costCents: 0 };
  const best = bestSwingIndex(swings);
  try {
    const found = await locate(swings[best], apiKey);
    return {
      swings: swings.map((s, i) => (i === best ? { ...s, clubPath: found.clubPath } : s)),
      club: { status: 'done', model: found.model, inputTokens: found.inputTokens, outputTokens: found.outputTokens },
      costCents: costCents(found.inputTokens, found.outputTokens),
    };
  } catch (e) {
    if (isCancel(e)) throw e;
    const w = waiting(e);
    return { swings, club: w.step, costCents: w.costCents };
  }
}

const NOT_CHECKED = 'Claude’s coaching didn’t match your numbers, so we left it out. The numbers above still stand.';

/**
 * Step 6 (spec 10): Claude writes the coaching for the best swing (spec 6.9). When spec 10's rules
 * can't be met for that swing, Claude isn't asked and the step ends with the reason; when its
 * coaching doesn't check out twice, the page shows the numbers only. Neither comes back with
 * Finish when online, which is for steps that couldn't run.
 */
export async function writeCoach({
  swings,
  apiKey,
  online,
  write,
}: {
  swings: DeepSwing[];
  apiKey: string | null;
  online: boolean;
  write(swing: DeepSwing, apiKey: string): Promise<CoachWritten>;
}): Promise<{ coaching: DeepCoaching | null; coach: ClaudeStep; costCents: number }> {
  if (swings.length === 0) return { coaching: null, coach: { ...PENDING_STEP }, costCents: 0 };
  const best = swings[bestSwingIndex(swings)];
  const blocker = coachingBlocker(best.checks);
  if (blocker) return { coaching: null, coach: { ...PENDING_STEP, status: 'failed', message: blocker }, costCents: 0 };
  if (!apiKey || !online) return { coaching: null, coach: { ...PENDING_STEP }, costCents: 0 };
  try {
    const w = await write(best, apiKey);
    const spent = { model: w.model, inputTokens: w.inputTokens, outputTokens: w.outputTokens };
    const cost = costCents(w.inputTokens, w.outputTokens);
    if (!w.coaching) return { coaching: null, coach: { status: 'failed', ...spent, message: NOT_CHECKED }, costCents: cost };
    return { coaching: w.coaching, coach: { status: 'done', ...spent }, costCents: cost };
  } catch (e) {
    if (isCancel(e)) throw e;
    const w = waiting(e);
    return { coaching: null, coach: w.step, costCents: w.costCents };
  }
}

/** Versions differ only in the Claude steps so far, so with nothing from either, nothing here is from an older one. A step that ended with no model was never asked (coachingBlocker). */
const nothingFromClaude = (a: DeepAnalysis): boolean => [a.club, a.coach].every((s) => s.status === 'pending' || s.model === null);

/** Whether running again would add something: these results came from an older version's Claude steps. */
export const hasOlderSteps = (a: DeepAnalysis, version: number): boolean => a.pipelineVersion < version && !nothingFromClaude(a);

/**
 * spec "User flow" 2: Finish when online runs steps 4 and 6 where they're still pending, from the
 * saved swings, so nothing is tracked again ("Errors and edge cases": Claude steps can be retried
 * without re-tracking). A step that's done or ended is left as it is.
 */
export async function finishPending({
  analysis,
  apiKey,
  online,
  version,
  locate,
  write,
}: {
  analysis: DeepAnalysis;
  apiKey: string | null;
  online: boolean;
  /** The pipeline version these steps belong to. */
  version: number;
  locate(swing: DeepSwing, apiKey: string): Promise<ClubFound>;
  write(swing: DeepSwing, apiKey: string): Promise<CoachWritten>;
}): Promise<DeepAnalysis> {
  let next = analysis;
  if (nothingFromClaude(analysis)) next = { ...next, pipelineVersion: version };
  if (analysis.club.status === 'pending') {
    const m = await markClub({ swings: next.swings, apiKey, online, locate });
    next = { ...next, swings: m.swings, club: m.club, costCents: next.costCents + m.costCents };
  }
  if (analysis.coach.status === 'pending') {
    const w = await writeCoach({ swings: next.swings, apiKey, online, write });
    next = { ...next, coaching: w.coaching, coach: w.coach, costCents: next.costCents + w.costCents };
  }
  return next === analysis ? analysis : { ...next, costCents: Math.round(next.costCents * 10) / 10 };
}
