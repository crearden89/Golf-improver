import { describe, expect, it, vi } from 'vitest';
import type { ClubPath, DeepSwing } from '../../domain/types';
import type { CheckResults } from '../../domain/deepChecks';
import { CHECK_KEYS } from './prompts';
import { ReviewError, costCents } from '../reviewMeta';
import { markClub, type ClubFound } from './claudeSteps';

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

  it('stops on Cancel', async () => {
    const locate = async (): Promise<ClubFound> => {
      throw new DOMException('Cancelled', 'AbortError');
    };
    await expect(markClub({ swings, apiKey: 'test-key', online: true, locate })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
