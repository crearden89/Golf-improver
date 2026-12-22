import { describe, expect, it, vi } from 'vitest';
import type { ClubPath, DeepAnalysis, DeepCoaching, DeepSwing } from '../../domain/types';
import type { CheckResults } from '../../domain/deepChecks';
import { CHECK_KEYS } from './prompts';
import { ChargedError, ReviewError, costCents } from '../reviewMeta';
import { finishPending, hasOlderSteps, markClub, writeCoach, type ClubFound } from './claudeSteps';
import type { CoachWritten } from './coachWriter';

const checks = (passed: number) => Object.fromEntries(CHECK_KEYS.map((k, i) => [k, i < passed])) as CheckResults;
const swing = (n: number, passed: number, tempo: number) =>
  ({ window: { startFrame: n * 100, endFrame: n * 100 + 99 }, metrics: { spineDeg: { address: 30 }, tempo }, checks: checks(passed), clubPath: null }) as unknown as DeepSwing;
// The middle swing passes the most checks, so it's the best (spec 6.9).
const swings = [swing(0, 3, 1.9), swing(1, 5, 2.8), swing(2, 2, 3.1)];
const path: ClubPath = { marks: [], segments: [{ startFrame: 110, points: [[500, 900]] }] };
const found: ClubFound = { clubPath: path, model: 'claude-test', inputTokens: 9000, outputTokens: 3000 };
const PENDING = { status: 'pending', model: null, inputTokens: 0, outputTokens: 0 };

describe('marking the club (spec 8 and "User flow" 2)', () => {
  it('marks the best swing only, and records the model, tokens and cost', async () => {
    const locate = vi.fn(async () => found);
    const out = await markClub({ swings, apiKey: 'test-key', online: true, locate });
    expect(locate).toHaveBeenCalledTimes(1);
    expect(locate).toHaveBeenCalledWith(swings[1], 'test-key');
    expect(out.swings[1]).toEqual({ ...swings[1], clubPath: path });
    expect(out.swings[0]).toBe(swings[0]);
    expect(out.swings[2]).toBe(swings[2]);
    expect(swings[1].clubPath).toBeNull();
    expect(out.club).toEqual({ status: 'done', model: 'claude-test', inputTokens: 9000, outputTokens: 3000 });
    expect(out.costCents).toBe(costCents(9000, 3000));
  });

  it('marks the only swing when there is one', async () => {
    const locate = vi.fn(async () => found);
    const out = await markClub({ swings: [swings[2]], apiKey: 'test-key', online: true, locate });
    expect(locate).toHaveBeenCalledWith(swings[2], 'test-key');
    expect(out.swings).toEqual([{ ...swings[2], clubPath: path }]);
  });

  it('saves the step for later, without calling Claude, with no key or no internet', async () => {
    for (const [apiKey, online] of [
      [null, true],
      ['', true],
      ['test-key', false],
    ] as const) {
      const locate = vi.fn(async () => found);
      const out = await markClub({ swings, apiKey, online, locate });
      expect(locate).not.toHaveBeenCalled();
      expect(out).toEqual({ swings, club: PENDING, costCents: 0 });
    }
  });

  it('keeps the phone’s results when Claude fails, with the reason in plain words', async () => {
    const locate = async (): Promise<ClubFound> => {
      throw new ReviewError('Too many requests right now. Wait a minute and try again.');
    };
    const out = await markClub({ swings, apiKey: 'test-key', online: true, locate });
    expect(out).toEqual({ swings, club: { ...PENDING, message: 'Too many requests right now. Wait a minute and try again.' }, costCents: 0 });
  });

  it('keeps the phone’s results for any other failure too', async () => {
    const locate = async (): Promise<ClubFound> => {
      throw new Error('Canvas not available.');
    };
    const out = await markClub({ swings, apiKey: 'test-key', online: true, locate });
    expect(out).toEqual({ swings, club: { ...PENDING, message: 'Something went wrong: Canvas not available.' }, costCents: 0 });
  });

  it('counts what a failed call cost, so it never looks free', async () => {
    const locate = async (): Promise<ClubFound> => {
      throw new ChargedError('The review was cut short. Try again.', { model: 'claude-test', inputTokens: 66000, outputTokens: 32000 });
    };
    expect(await markClub({ swings, apiKey: 'test-key', online: true, locate })).toEqual({
      swings,
      club: { status: 'pending', model: 'claude-test', inputTokens: 66000, outputTokens: 32000, message: 'The review was cut short. Try again.' },
      costCents: costCents(66000, 32000),
    });
  });

  it('saves only the model and the token counts of a failed call, never the reply', async () => {
    const reply = { result: { frames: 'nothing usable' }, model: 'claude-test', inputTokens: 66000, outputTokens: 3000 };
    const locate = async (): Promise<ClubFound> => {
      throw new ChargedError('The AI coach replied in an unexpected format. Try again.', reply);
    };
    const { club } = await markClub({ swings, apiKey: 'test-key', online: true, locate });
    expect(club).toEqual({ status: 'pending', model: 'claude-test', inputTokens: 66000, outputTokens: 3000, message: 'The AI coach replied in an unexpected format. Try again.' });
  });

  it('stops on Cancel', async () => {
    const locate = async (): Promise<ClubFound> => {
      throw new DOMException('Cancelled', 'AbortError');
    };
    await expect(markClub({ swings, apiKey: 'test-key', online: true, locate })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

const coaching = { howToCheck: 'Film again and beat 0.8 s.' } as DeepCoaching;
const written: CoachWritten = { coaching, problems: [], model: 'claude-test', inputTokens: 2000, outputTokens: 800 };

describe('writing the coaching (spec 10 and "User flow" 2)', () => {
  it('writes for the best swing, and records the model, tokens and cost', async () => {
    const write = vi.fn(async () => written);
    const out = await writeCoach({ swings, apiKey: 'test-key', online: true, write });
    expect(write).toHaveBeenCalledWith(swings[1], 'test-key');
    expect(out).toEqual({ coaching, coach: { status: 'done', model: 'claude-test', inputTokens: 2000, outputTokens: 800 }, costCents: costCents(2000, 800) });
  });

  it('saves the step for later, without calling Claude, with no key or no internet', async () => {
    for (const [apiKey, online] of [
      [null, true],
      ['test-key', false],
    ] as const) {
      const write = vi.fn(async () => written);
      expect(await writeCoach({ swings, apiKey, online, write })).toEqual({ coaching: null, coach: PENDING, costCents: 0 });
      expect(write).not.toHaveBeenCalled();
    }
  });

  it('doesn’t ask Claude when the rules can’t be met, and says why', async () => {
    const write = vi.fn(async () => written);
    const out = await writeCoach({ swings: [swing(0, 9, 3)], apiKey: 'test-key', online: true, write });
    expect(write).not.toHaveBeenCalled();
    expect(out).toEqual({
      coaching: null,
      coach: { status: 'failed', model: null, inputTokens: 0, outputTokens: 0, message: 'All nine checks passed, so there’s no one thing to fix. Film again soon to check it holds.' },
      costCents: 0,
    });
  });

  it('shows the numbers only when the coaching didn’t check out twice, and still counts the cost', async () => {
    const write = async (): Promise<CoachWritten> => ({ ...written, coaching: null, problems: ['the main fix (hipTurnBack) is a low-confidence check'], inputTokens: 4000, outputTokens: 1600 });
    const out = await writeCoach({ swings, apiKey: 'test-key', online: true, write });
    expect(out).toEqual({
      coaching: null,
      coach: { status: 'failed', model: 'claude-test', inputTokens: 4000, outputTokens: 1600, message: 'Claude’s coaching didn’t match your numbers, so we left it out. The numbers above still stand.' },
      costCents: costCents(4000, 1600),
    });
  });

  it('counts what a failed call cost', async () => {
    const write = async (): Promise<CoachWritten> => {
      throw new ChargedError('The AI coach replied in an unexpected format. Try again.', { model: 'claude-test', inputTokens: 20000, outputTokens: 5000 });
    };
    expect(await writeCoach({ swings, apiKey: 'test-key', online: true, write })).toEqual({
      coaching: null,
      coach: { status: 'pending', model: 'claude-test', inputTokens: 20000, outputTokens: 5000, message: 'The AI coach replied in an unexpected format. Try again.' },
      costCents: costCents(20000, 5000),
    });
  });

  it('keeps the step for later when Claude fails, and stops on Cancel', async () => {
    const busy = async (): Promise<CoachWritten> => {
      throw new ReviewError('Too many requests right now. Wait a minute and try again.');
    };
    expect(await writeCoach({ swings, apiKey: 'test-key', online: true, write: busy })).toEqual({
      coaching: null,
      coach: { ...PENDING, message: 'Too many requests right now. Wait a minute and try again.' },
      costCents: 0,
    });
    const cancel = async (): Promise<CoachWritten> => {
      throw new DOMException('Cancelled', 'AbortError');
    };
    await expect(writeCoach({ swings, apiKey: 'test-key', online: true, write: cancel })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('results from an older version (upgrade design)', () => {
  const done = { status: 'done', model: 'claude-test', inputTokens: 1, outputTokens: 1 };
  const saved = (over: object) => ({ pipelineVersion: 1, club: done, coach: done, ...over }) as unknown as DeepAnalysis;

  it('are worth running again when a Claude step ran in the older version', () => {
    expect(hasOlderSteps(saved({}), 2)).toBe(true);
    expect(hasOlderSteps(saved({ coach: PENDING }), 2)).toBe(true);
    expect(hasOlderSteps(saved({ club: PENDING }), 2)).toBe(true);
  });

  it('are not when nothing has been asked of Claude yet, since finishing them uses this version', () => {
    expect(hasOlderSteps(saved({ club: PENDING, coach: PENDING }), 2)).toBe(false);
  });

  it('tell a step Claude was never asked for from one it tried', () => {
    // Too few checks passed for any coaching, so only the club step was ever waiting (coachingBlocker).
    const neverAsked = { ...PENDING, status: 'failed', message: 'x' };
    expect(hasOlderSteps(saved({ club: PENDING, coach: neverAsked }), 2)).toBe(false);
    expect(hasOlderSteps(saved({ club: done, coach: neverAsked }), 2)).toBe(true);
    // Tried twice and left out: a newer version may do better.
    expect(hasOlderSteps(saved({ club: PENDING, coach: { ...done, status: 'failed' } }), 2)).toBe(true);
    // Charged for, but it gave nothing to keep.
    expect(hasOlderSteps(saved({ club: { ...done, status: 'pending' }, coach: PENDING }), 2)).toBe(false);
  });

  it('are not older at all when they come from this version', () => {
    expect(hasOlderSteps(saved({ pipelineVersion: 2 }), 2)).toBe(false);
  });
});

describe('Finish when online (spec "User flow" 2: steps 4 and 6 again, without tracking again)', () => {
  const analysis = { clipId: 7, swings, coaching: null, club: PENDING, coach: PENDING, costCents: 0 } as unknown as DeepAnalysis;

  it('runs both pending steps and adds up the cost', async () => {
    const locate = vi.fn(async () => found);
    const write = vi.fn(async () => written);
    const out = await finishPending({ analysis, apiKey: 'test-key', online: true, version: 2, locate, write });
    expect(locate).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(out.swings[1], 'test-key');
    expect(out.swings[1].clubPath).toEqual(path);
    expect(out).toMatchObject({ clipId: 7, coaching, club: { status: 'done' }, coach: { status: 'done' } });
    expect(out.costCents).toBe(Math.round((costCents(9000, 3000) + costCents(2000, 800)) * 10) / 10);
  });

  it('runs only the steps still pending', async () => {
    const done = { ...analysis, club: { status: 'done', model: 'claude-test', inputTokens: 9000, outputTokens: 3000 }, costCents: 9.6 } as DeepAnalysis;
    const locate = vi.fn(async () => found);
    const write = vi.fn(async () => written);
    const out = await finishPending({ analysis: done, apiKey: 'test-key', online: true, version: 2, locate, write });
    expect(locate).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(1);
    expect(out.club).toBe(done.club);
    expect(out.costCents).toBe(Math.round((9.6 + costCents(2000, 800)) * 10) / 10);
  });

  it('counts as this version only when neither Claude step had run in an older one', async () => {
    const older = { ...analysis, pipelineVersion: 1 };
    const steps = { apiKey: 'test-key', online: true, version: 2, locate: async () => found, write: async () => written };
    expect((await finishPending({ analysis: older, ...steps })).pipelineVersion).toBe(2);
    // The club line here was drawn by the older version, so the page should still offer to run again.
    const half = { ...older, club: { status: 'done', model: 'claude-test', inputTokens: 9000, outputTokens: 3000 } } as DeepAnalysis;
    expect((await finishPending({ analysis: half, ...steps })).pipelineVersion).toBe(1);
  });

  it('adds a failed try’s cost to what was spent before', async () => {
    const locate = async (): Promise<ClubFound> => {
      throw new ChargedError('The review was cut short. Try again.', { model: 'claude-test', inputTokens: 66000, outputTokens: 1000 });
    };
    const out = await finishPending({ analysis: { ...analysis, costCents: 12.5 }, apiKey: 'test-key', online: true, version: 2, locate, write: async () => written });
    expect(out.club).toMatchObject({ status: 'pending', message: 'The review was cut short. Try again.' });
    expect(out.costCents).toBe(Math.round((12.5 + costCents(66000, 1000) + costCents(2000, 800)) * 10) / 10);
  });

  it('leaves a step that can’t be written alone', async () => {
    const failed = { ...analysis, club: { status: 'done', model: 'm', inputTokens: 1, outputTokens: 1 }, coach: { ...PENDING, status: 'failed', message: 'x' } } as DeepAnalysis;
    const write = vi.fn(async () => written);
    expect(await finishPending({ analysis: failed, apiKey: 'test-key', online: true, version: 2, locate: async () => found, write })).toEqual(failed);
    expect(write).not.toHaveBeenCalled();
  });
});
