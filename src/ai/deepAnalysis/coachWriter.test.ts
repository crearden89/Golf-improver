import { describe, expect, it, vi } from 'vitest';
import type { DeepSwing } from '../../domain/types';
import { checkValues } from '../../domain/deepMetrics';
import { countPassed, judgeChecks } from '../../domain/deepChecks';
import { describeFlight } from '../../domain/handedness';
import { ChargedError, ReviewError } from '../reviewMeta';
import { CHECK_KEYS, COACH_SCHEMA, coachSystemPrompt, coachUserPrompt } from './prompts';
import type { ClaudeCall, ClaudeReply } from './claude';
import { coachInput, writeCoaching } from './coachWriter';

// A slow swing: fails the backswing, downswing, tempo and hip turn checks; passes the other five.
const metrics = {
  spineDeg: { address: 38 },
  headMaxCm: 3.04,
  trailKneeStraightenDeg: 8,
  backswingS: 1.9,
  downswingS: 1.0,
  tempo: 1.9,
  pauseS: 0.1,
  spineLossDeg: 2,
  hipTurnBackDeg: 20,
  hipsOpenAtImpactDeg: 36,
};
const checks = judgeChecks(checkValues(metrics as unknown as DeepSwing['metrics']));
const swing = { metrics, checks, score: countPassed(checks) } as unknown as DeepSwing;
const clip = { club: '7 iron', startDirection: 'straight', curve: 'left', strike: 'unsure', note: 'Felt rushed.' } as const;
const golfer = { handedness: 'right', stage: 2 } as const;

const good = {
  strongPoints: [
    { checkKey: 'headSteady', title: 'Still head', text: 'Your head moved 3.0 cm, as steady as a pro.' },
    { checkKey: 'postureHeld', title: 'Kept your bend', text: 'You stood up only 2°.' },
  ],
  mainFix: { checkKey: 'downswingTime', title: 'Swing down faster', text: 'Your downswing took 1.00 s. Pros take about 0.3 s.' },
  drills: [0, 1, 2].map((i) => ({ name: `Drill ${i + 1}`, how: 'Swish the club past the ball spot.', reps: '3 sets of 10 swings', libraryDrillId: 'none' })),
  howToCheck: 'Film again and beat 0.8 s for the downswing.',
  styleMatch: { player: 'none', why: '' },
};
const lowFix = { ...good, mainFix: { ...good.mainFix, checkKey: 'hipTurnBack' } };
const reply = (result: unknown): ClaudeReply => ({ result, model: 'claude-test', inputTokens: 2000, outputTokens: 800 });
const signal = new AbortController().signal;

describe('the coach writer’s input (spec 10)', () => {
  it('gives Claude the nine checks in table order, the timings and the golfer’s notes, as words and numbers', () => {
    const input = coachInput(swing, clip, golfer);
    expect(input.checks.map((c) => c.key)).toEqual([...CHECK_KEYS]);
    expect(input.checks[1]).toEqual({ key: 'headSteady', label: 'Head stays still', you: '3.0 cm', average: 'about 5 cm', pro: 'about 3 cm', passed: true, confidence: 'normal' });
    expect(input.checks.find((c) => c.key === 'hipTurnBack')).toMatchObject({ passed: false, confidence: 'low' });
    expect(input.checks.find((c) => c.key === 'tempo')).toMatchObject({ you: '1.9 to 1', passed: false });
    expect(input).toMatchObject({
      handedness: 'right',
      stage: 2,
      club: '7 iron',
      ballFlight: describeFlight('right', 'straight', 'left'),
      strike: 'not sure',
      note: 'Felt rushed.',
      score: 5,
      timings: { backswingS: 1.9, downswingS: 1.0, tempo: 1.9, pauseS: 0.1 },
    });
  });
});

describe('writing the coaching (spec 10)', () => {
  const inputOf = () => coachInput(swing, clip, golfer);

  it('asks once, with the coach prompts, the schema and no pictures, and keeps a reply that checks out', async () => {
    const input = inputOf();
    const ask = vi.fn(async (_call: ClaudeCall) => reply(good));
    const out = await writeCoaching({ apiKey: 'test-key', input, checks, signal }, ask);
    expect(ask).toHaveBeenCalledTimes(1);
    const call = ask.mock.calls[0][0];
    expect(call).toMatchObject({ apiKey: 'test-key', system: coachSystemPrompt('right', 2), text: coachUserPrompt(input), signal });
    expect(call.schema).toBe(COACH_SCHEMA);
    expect(call.imagesBase64 ?? []).toEqual([]);
    expect(out).toEqual({ coaching: good, problems: [], model: 'claude-test', inputTokens: 2000, outputTokens: 800 });
  });

  it('asks once more, saying what was wrong, and counts both calls', async () => {
    const input = inputOf();
    const ask = vi.fn<(call: ClaudeCall) => Promise<ClaudeReply>>().mockResolvedValueOnce(reply(lowFix)).mockResolvedValueOnce(reply(good));
    const out = await writeCoaching({ apiKey: 'test-key', input, checks, signal }, ask);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[1][0].text).toBe(
      `${coachUserPrompt(input)}\nYour last answer broke these rules: the main fix (hipTurnBack) is a low-confidence check. Write it again and keep every rule.`,
    );
    expect(out).toEqual({ coaching: good, problems: [], model: 'claude-test', inputTokens: 4000, outputTokens: 1600 });
  });

  it('gives up after the second try, so only the numbers are shown', async () => {
    const input = inputOf();
    const ask = vi.fn(async (_call: ClaudeCall) => reply(lowFix));
    const out = await writeCoaching({ apiKey: 'test-key', input, checks, signal }, ask);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(out).toEqual({ coaching: null, problems: ['the main fix (hipTurnBack) is a low-confidence check'], model: 'claude-test', inputTokens: 4000, outputTokens: 1600 });
  });

  it('keeps the first try’s cost when the second fails', async () => {
    const call = { apiKey: 'test-key', input: inputOf(), checks, signal };
    const once = () => vi.fn<(call: ClaudeCall) => Promise<ClaudeReply>>().mockResolvedValueOnce(reply(lowFix));
    // The second try never got an answer…
    const lost = await writeCoaching(call, once().mockRejectedValueOnce(new ReviewError('We lost the connection.'))).catch((e: unknown) => e);
    expect(lost).toBeInstanceOf(ChargedError);
    expect(lost).toMatchObject({ message: 'We lost the connection.', spent: { model: 'claude-test', inputTokens: 2000, outputTokens: 800 } });
    // …or was charged for too.
    const charged = new ChargedError('The review was cut short.', { model: 'claude-other', inputTokens: 100, outputTokens: 10 });
    expect(await writeCoaching(call, once().mockRejectedValueOnce(charged)).catch((e: unknown) => e)).toMatchObject({
      message: 'The review was cut short.',
      spent: { model: 'claude-other', inputTokens: 2100, outputTokens: 810 },
    });
    // Cancel stays Cancel.
    await expect(writeCoaching(call, once().mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError')))).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('passes Claude’s errors on', async () => {
    const ask = async (): Promise<ClaudeReply> => {
      throw new ReviewError('No connection to the AI coach. Check your internet connection.');
    };
    await expect(writeCoaching({ apiKey: 'test-key', input: inputOf(), checks, signal }, ask)).rejects.toThrow('No connection');
  });
});
