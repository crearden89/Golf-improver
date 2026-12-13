import { afterEach, describe, expect, it } from 'vitest';
import type { DeepAnalysis } from '../../domain/types';
import type { Pt } from '../../domain/deepMetrics';
import { ReviewError } from '../reviewMeta';
import type { FinishInput, RunInput } from './run';
import { answerBall, cancelDeepRun, clearRunStatus, finishDeepRun, runStatus, startDeepRun, subscribe, type RunDeps } from './runStore';

const clip = { id: 7, blob: new Blob(), kind: 'video', angle: 'downTheLine' } as RunInput['clip'];
const input = { clip, heightCm: 175, handedness: 'left' as const, stage: 2 as const };
const analysis = { clipId: 7, swings: [] } as unknown as DeepAnalysis;

/** A run the test steps through by hand: it reports progress, may ask for the ball, then ends. */
function manualRun() {
  let seen!: RunInput;
  let finish!: (a: DeepAnalysis) => void;
  let fail!: (e: unknown) => void;
  const saved: DeepAnalysis[] = [];
  const deps: RunDeps = {
    run: async () => (i) => {
      seen = i;
      return new Promise<DeepAnalysis>((res, rej) => {
        finish = res;
        fail = rej;
        i.signal.addEventListener('abort', () => rej(new DOMException('Cancelled', 'AbortError')));
      });
    },
    save: async (a) => {
      saved.push(a);
      return 1;
    },
    apiKey: async () => null,
    finish: async () => async () => {
      throw new Error('not used');
    },
  };
  return { deps, saved, input: () => seen, finish: (a: DeepAnalysis) => finish(a), fail: (e: unknown) => fail(e) };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

afterEach(async () => {
  cancelDeepRun();
  await tick();
  clearRunStatus(7);
});

describe('running Deep analysis in the background (spec "User flow" 2)', () => {
  it('shows each step and frame count, saves the result and then shows nothing more', async () => {
    const m = manualRun();
    let calls = 0;
    const stop = subscribe(() => calls++);
    expect(startDeepRun(input, m.deps)).toBe(true);
    expect(runStatus(7)).toEqual({ kind: 'running', progress: { step: 'find' } });
    await tick();
    m.input().onProgress({ step: 'track', done: 40, total: 200 });
    expect(runStatus(7)).toEqual({ kind: 'running', progress: { step: 'track', done: 40, total: 200 } });
    m.finish(analysis);
    await tick();
    expect(m.saved).toEqual([analysis]);
    expect(runStatus(7)).toBeUndefined();
    expect(calls).toBeGreaterThanOrEqual(3);
    stop();
  });

  it('gives the run the Claude key saved on this phone, or none', async () => {
    const m = manualRun();
    startDeepRun(input, { ...m.deps, apiKey: async () => 'test-key' });
    await tick();
    expect(m.input().apiKey).toBe('test-key');
    cancelDeepRun();
    await tick();
    const n = manualRun();
    startDeepRun(input, n.deps);
    await tick();
    expect(n.input().apiKey).toBeNull();
  });

  it('runs one analysis at a time', async () => {
    const m = manualRun();
    expect(startDeepRun(input, m.deps)).toBe(true);
    expect(startDeepRun({ ...input, clip: { ...clip, id: 8 } }, manualRun().deps)).toBe(false);
    expect(runStatus(8)).toBeUndefined();
  });

  it('asks for the ball and passes the tap back (spec 7)', async () => {
    const m = manualRun();
    startDeepRun(input, m.deps);
    await tick();
    m.input().onProgress({ step: 'measure' });
    const prompt = { imageUrl: 'data:image/jpeg;base64,', width: 1080, height: 1920 };
    const answer = m.input().askForBall(prompt);
    expect(runStatus(7)).toEqual({ kind: 'ball', progress: { step: 'measure' }, prompt });
    answerBall([371, 1473]);
    expect(await answer).toEqual<Pt>([371, 1473]);
    expect(runStatus(7)).toEqual({ kind: 'running', progress: { step: 'measure' } });
  });

  it('shows the golfer’s words for a problem with the clip', async () => {
    const m = manualRun();
    startDeepRun(input, m.deps);
    await tick();
    m.fail(new ReviewError('We couldn’t find a swing in this clip.'));
    await tick();
    expect(runStatus(7)).toEqual({ kind: 'error', message: 'We couldn’t find a swing in this clip.' });
    expect(m.saved).toEqual([]);
  });

  it('says something went wrong for anything else', async () => {
    const m = manualRun();
    startDeepRun(input, m.deps);
    await tick();
    m.fail(new Error('decode failed'));
    await tick();
    expect(runStatus(7)).toEqual({ kind: 'error', message: 'Something went wrong: decode failed' });
  });

  it('stops on Cancel, answers a waiting ball question with a skip, and saves nothing', async () => {
    const m = manualRun();
    startDeepRun(input, m.deps);
    await tick();
    const answer = m.input().askForBall({ imageUrl: '', width: 1, height: 1 });
    cancelDeepRun();
    expect(await answer).toBeNull();
    await tick();
    expect(runStatus(7)).toBeUndefined();
    expect(m.saved).toEqual([]);
    // Free for the next run.
    expect(startDeepRun(input, manualRun().deps)).toBe(true);
  });

  it('stops on Cancel even when the run is stuck waiting on the video, and never saves what it returns later', async () => {
    let late!: (a: DeepAnalysis) => void;
    const saved: DeepAnalysis[] = [];
    const deps: RunDeps = {
      ...manualRun().deps,
      // A seek that never settles: this run doesn't hear Cancel.
      run: async () => () =>
        new Promise<DeepAnalysis>((res) => {
          late = res;
        }),
      save: async (a) => {
        saved.push(a);
        return 1;
      },
    };
    startDeepRun(input, deps);
    await tick();
    cancelDeepRun();
    await tick();
    expect(runStatus(7)).toBeUndefined();
    expect(startDeepRun(input, manualRun().deps)).toBe(true);
    late(analysis);
    await tick();
    expect(saved).toEqual([]);
  });
});

describe('Finish when online (spec "User flow" 2)', () => {
  const pending = { status: 'pending', model: null, inputTokens: 0, outputTokens: 0 } as const;
  const stored = { id: 3, clipId: 7, swings: [], club: { status: 'done', model: 'm', inputTokens: 1, outputTokens: 1 }, coach: pending } as unknown as DeepAnalysis;
  const finished = { ...stored, coach: { status: 'done', model: 'm', inputTokens: 1, outputTokens: 1 } } as DeepAnalysis;

  it('runs the pending Claude steps in the background with the saved key, shows them, and saves the result', async () => {
    let seen!: FinishInput;
    let done!: (a: DeepAnalysis) => void;
    const saved: DeepAnalysis[] = [];
    const deps: RunDeps = {
      ...manualRun().deps,
      apiKey: async () => 'test-key',
      save: async (a) => {
        saved.push(a);
        return 3;
      },
      finish: async () => (i) => {
        seen = i;
        return new Promise<DeepAnalysis>((res) => {
          done = res;
        });
      },
    };
    expect(finishDeepRun({ analysis: stored, clip, stage: 2 }, deps)).toBe(true);
    // Only the coaching is pending here, so it starts at step 6.
    expect(runStatus(7)).toEqual({ kind: 'running', progress: { step: 'write' } });
    await tick();
    expect(seen).toMatchObject({ analysis: stored, clip, stage: 2, apiKey: 'test-key' });
    seen.onProgress({ step: 'write' });
    done(finished);
    await tick();
    expect(saved).toEqual([finished]);
    expect(runStatus(7)).toBeUndefined();
  });

  it('waits its turn behind a running analysis', async () => {
    expect(startDeepRun(input, manualRun().deps)).toBe(true);
    expect(finishDeepRun({ analysis: stored, clip, stage: 2 }, manualRun().deps)).toBe(false);
  });
});
