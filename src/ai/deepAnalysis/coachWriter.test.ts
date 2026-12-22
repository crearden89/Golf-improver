import { describe, expect, it, vi } from 'vitest';
import type { DeepSwing } from '../../domain/types';
import type { MomentKey } from '../../domain/keyMoments';
import { checkValues } from '../../domain/deepMetrics';
import { countPassed, judgeChecks } from '../../domain/deepChecks';
import { describeFlight } from '../../domain/handedness';
import { ChargedError, ReviewError } from '../reviewMeta';
import { CHECK_KEYS, COACH_SCHEMA, coachSystemPrompt, coachUserPrompt } from './prompts';
import type { ClaudeCall, ClaudeReply } from './claude';
import { coachInput, drawKeyStills, writeCoaching, type KeyStill } from './coachWriter';
import type { VideoFrames } from './video';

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
const still = (moment: MomentKey): KeyStill => ({ moment, label: `Picture of ${moment}:`, base64: `jpeg-${moment}` });
const stills = [still('setup'), still('top'), still('finish')];
const note = { moment: 'finish', kind: 'good', title: 'Balanced finish', text: 'You hold your finish on your lead foot, which shows good balance.' };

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

  it('asks once, with the coach prompts, the schema and the key stills, and keeps a reply that checks out', async () => {
    const input = inputOf();
    const ask = vi.fn(async (_call: ClaudeCall) => reply({ ...good, seen: [note, { ...note, moment: 'impact' }] }));
    const out = await writeCoaching({ apiKey: 'test-key', input, checks, stills, signal }, ask);
    expect(ask).toHaveBeenCalledTimes(1);
    const call = ask.mock.calls[0][0];
    expect(call).toMatchObject({ apiKey: 'test-key', system: coachSystemPrompt('right', 2, true), text: coachUserPrompt(input), signal });
    expect(call.schema).toBe(COACH_SCHEMA);
    expect(call.pictures?.map((p) => [p.label, p.base64])).toEqual([
      ['Picture of setup:', 'jpeg-setup'],
      ['Picture of top:', 'jpeg-top'],
      ['Picture of finish:', 'jpeg-finish'],
    ]);
    // The note about impact goes: Claude had no still of it.
    expect(out).toEqual({ coaching: { ...good, seen: [note] }, problems: [], model: 'claude-test', inputTokens: 2000, outputTokens: 800 });
  });

  it('writes from the numbers alone when there are no stills', async () => {
    const ask = vi.fn(async (_call: ClaudeCall) => reply({ ...good, seen: [note] }));
    const out = await writeCoaching({ apiKey: 'test-key', input: inputOf(), checks, stills: [], signal }, ask);
    expect(ask.mock.calls[0][0].system).toBe(coachSystemPrompt('right', 2));
    expect(ask.mock.calls[0][0].pictures).toEqual([]);
    expect(out.coaching).toEqual(good);
  });

  it('asks once more, saying what was wrong, and counts both calls', async () => {
    const input = inputOf();
    const ask = vi.fn<(call: ClaudeCall) => Promise<ClaudeReply>>().mockResolvedValueOnce(reply(lowFix)).mockResolvedValueOnce(reply(good));
    const out = await writeCoaching({ apiKey: 'test-key', input, checks, stills, signal }, ask);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[1][0].text).toBe(
      `${coachUserPrompt(input)}\nYour last answer broke these rules: the main fix (hipTurnBack) is a low-confidence check. Write it again and keep every rule.`,
    );
    expect(ask.mock.calls[1][0].pictures).toEqual(ask.mock.calls[0][0].pictures);
    // It looked at the stills and had nothing to add: an empty list, not a missing one.
    expect(out).toEqual({ coaching: { ...good, seen: [] }, problems: [], model: 'claude-test', inputTokens: 4000, outputTokens: 1600 });
  });

  it('gives up after the second try, so only the numbers are shown', async () => {
    const input = inputOf();
    const ask = vi.fn(async (_call: ClaudeCall) => reply(lowFix));
    const out = await writeCoaching({ apiKey: 'test-key', input, checks, stills, signal }, ask);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(out).toEqual({ coaching: null, problems: ['the main fix (hipTurnBack) is a low-confidence check'], model: 'claude-test', inputTokens: 4000, outputTokens: 1600 });
  });

  it('keeps the first try’s cost when the second fails', async () => {
    const call = { apiKey: 'test-key', input: inputOf(), checks, stills, signal };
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
    await expect(writeCoaching({ apiKey: 'test-key', input: inputOf(), checks, stills, signal }, ask)).rejects.toThrow('No connection');
  });
});

describe('the stills of the key moments (upgrade design, "What the coach sees")', () => {
  const at = (y: number) => Array.from({ length: 61 }, () => [500, y] as [number, number]);
  // The hands never pass the hips here, so the two halfway moments are left out.
  const tracked = {
    window: { startFrame: 100, endFrame: 160 },
    keyFrames: { address: [100, 110], takeaway: 112, top: 130, downswingStart: 132, impact: 140, finish: 155 },
    frames: { left_wrist: at(900), right_wrist: at(900), left_hip: at(1000), right_hip: at(1000), left_ear: at(500), left_ankle: at(1500) },
  } as unknown as DeepSwing;
  const video = (over: Partial<VideoFrames> = {}): VideoFrames => ({
    fps: 30,
    frameCount: 300,
    width: 1080,
    height: 1920,
    frame: async (i) => ({ frame: i }) as unknown as HTMLCanvasElement,
    close: () => {},
    ...over,
  });
  const draw = vi.fn((source: CanvasImageSource) => `jpeg-${(source as unknown as { frame: number }).frame}`);

  it('draws each one it can find, named and timed, all with the same crop', async () => {
    const out = await drawKeyStills(async () => video(), tracked, signal, draw);
    expect(out).toEqual([
      { moment: 'setup', label: 'Picture 1 of 4, “setup” (Set-up, 3.50 s):', base64: 'jpeg-105' },
      { moment: 'top', label: 'Picture 2 of 4, “top” (Top, 4.33 s):', base64: 'jpeg-130' },
      { moment: 'impact', label: 'Picture 3 of 4, “impact” (Impact, 4.67 s):', base64: 'jpeg-140' },
      { moment: 'finish', label: 'Picture 4 of 4, “finish” (Finish, 5.17 s):', base64: 'jpeg-155' },
    ]);
    const layouts = draw.mock.calls.map((c) => (c as unknown[])[1]);
    expect(new Set(layouts).size).toBe(1);
    expect(layouts[0]).toMatchObject({ picture: { x: 0, y: 0 }, height: 1280 });
  });

  it('gives none when the video or a picture can’t be read, so the coaching still gets written', async () => {
    const closed = async (): Promise<VideoFrames> => {
      throw new ReviewError('We couldn’t read this video on this phone. Try filming it again.');
    };
    expect(await drawKeyStills(closed, tracked, signal, draw)).toEqual([]);
    const broken = video({
      frame: async (i) => {
        if (i > 120) throw new Error('Could not read the video file.');
        return { frame: i } as unknown as HTMLCanvasElement;
      },
    });
    expect(await drawKeyStills(async () => broken, tracked, signal, draw)).toEqual([]);
  });

  it('stops on Cancel', async () => {
    const controller = new AbortController();
    const cancelling = video({
      frame: async (i) => {
        controller.abort();
        return { frame: i } as unknown as HTMLCanvasElement;
      },
    });
    await expect(drawKeyStills(async () => cancelling, tracked, controller.signal, draw)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
