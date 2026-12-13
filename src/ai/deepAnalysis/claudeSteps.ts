/**
 * The steps that ask Claude (spec "Pipeline": 4, marking the club, and 6, writing the coaching).
 * They run after the phone's own steps, so a failure here never loses the phone's work: the step
 * is saved as pending with the reason, and can be run again without tracking the body again
 * (spec "User flow" 2 and "Errors and edge cases").
 */
import type { ClaudeStep, ClubPath, DeepSwing } from '../../domain/types';
import { checkValues } from '../../domain/deepMetrics';
import { rankSwings } from '../../domain/deepChecks';
import { ReviewError, costCents } from '../reviewMeta';

export interface ClubFound {
  clubPath: ClubPath;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export const PENDING_STEP = { status: 'pending', model: null, inputTokens: 0, outputTokens: 0 } as const;

/** spec 6.9: the swing the Claude steps look at, the best one when a clip has several. */
export function bestSwingIndex(swings: DeepSwing[]): number {
  return rankSwings(swings.map((s) => ({ values: checkValues(s.metrics), checks: s.checks })))?.best ?? 0;
}

const isCancel = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const reason = (e: unknown) => (e instanceof ReviewError ? e.message : `Something went wrong: ${e instanceof Error ? e.message : String(e)}`);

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
    return { swings, club: { ...PENDING_STEP, message: reason(e) }, costCents: 0 };
  }
}
