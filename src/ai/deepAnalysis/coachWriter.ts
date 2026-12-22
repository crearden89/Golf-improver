/**
 * Step 6, writing the coaching (spec 10): one Claude call with the best swing's numbers in words,
 * never a picture or the video. The reply is checked against the numbers before it can be shown,
 * with one more try that says what was wrong. Loaded only when the step runs, like the club step.
 */
import type { DeepCoaching, DeepSwing, Handedness, StageId, SwingClip } from '../../domain/types';
import { checkValues } from '../../domain/deepMetrics';
import { formatValue, validateCoaching, type CheckResults } from '../../domain/deepChecks';
import { BENCHMARKS } from '../../domain/deepBenchmarks';
import { describeFlight } from '../../domain/handedness';
import { COACH_SCHEMA, coachSystemPrompt, coachUserPrompt, type CoachInput } from './prompts';
import { ChargedError, ReviewError, type Spent } from '../reviewMeta';
import { askClaude, type ClaudeCall, type ClaudeReply } from './claude';

/** spec 10: the nine checks as the table shows them, the timings, and what the golfer noted about the shot. */
export function coachInput(
  swing: DeepSwing,
  clip: Pick<SwingClip, 'club' | 'startDirection' | 'curve' | 'strike' | 'note'>,
  golfer: { handedness: Handedness; stage: StageId },
): CoachInput {
  const values = checkValues(swing.metrics);
  const m = swing.metrics;
  return {
    handedness: golfer.handedness,
    stage: golfer.stage,
    club: clip.club,
    ballFlight: describeFlight(golfer.handedness, clip.startDirection, clip.curve),
    // As the AI coach review words an unanswered strike.
    strike: clip.strike === 'unsure' ? 'not sure' : clip.strike,
    note: clip.note,
    checks: BENCHMARKS.map((b) => ({
      key: b.key,
      label: b.label,
      you: formatValue(b.key, values[b.key]),
      average: b.average,
      pro: b.pro,
      passed: swing.checks[b.key],
      confidence: b.confidence,
    })),
    score: swing.score,
    timings: { backswingS: m.backswingS, downswingS: m.downswingS, tempo: m.tempo, pauseS: m.pauseS },
  };
}

export interface CoachWritten extends Spent {
  /** Null when neither try passed the checks: the page then shows the numbers only (spec 10). */
  coaching: DeepCoaching | null;
  /** What was wrong with the last try, empty when it passed. */
  problems: string[];
}

/** spec 10: ask, check the reply against the numbers, and on failure ask once more, then give up. */
export async function writeCoaching(
  call: { apiKey: string; input: CoachInput; checks: CheckResults; signal: AbortSignal },
  ask: (call: ClaudeCall) => Promise<ClaudeReply> = askClaude,
): Promise<CoachWritten> {
  const base = {
    apiKey: call.apiKey,
    system: coachSystemPrompt(call.input.handedness, call.input.stage),
    schema: COACH_SCHEMA as unknown as Record<string, unknown>,
    signal: call.signal,
  };
  const text = coachUserPrompt(call.input);
  let spent: Spent = { model: '', inputTokens: 0, outputTokens: 0 };
  const plus = (s: Spent): Spent => ({ model: s.model, inputTokens: spent.inputTokens + s.inputTokens, outputTokens: spent.outputTokens + s.outputTokens });
  let problems: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    // The second try says what broke, so it isn't the same request again; the given prompts stay as written.
    const retryNote = attempt === 0 ? '' : `\nYour last answer broke these rules: ${problems.join('; ')}. Write it again and keep every rule.`;
    let reply: ClaudeReply;
    try {
      reply = await ask({ ...base, text: text + retryNote });
    } catch (e) {
      // The first try was paid for, whatever became of the second.
      if (attempt === 0 || !(e instanceof ReviewError)) throw e;
      throw new ChargedError(e.message, e instanceof ChargedError ? plus(e.spent) : spent);
    }
    spent = plus(reply);
    const checked = validateCoaching(reply.result, call.checks);
    if (checked.ok) return { coaching: checked.coaching, problems: [], ...spent };
    problems = checked.problems;
  }
  return { coaching: null, problems, ...spent };
}
