import { describe, expect, it } from 'vitest';
// Tests may read the golden files; the app never imports from docs/ (spec 13.1).
import landmarksRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.landmarks.json?raw';
import expectedRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.expected.json?raw';
import { analyseSwing, centredMean, fineFrames, findSwingWindows, tooManyMissing, unwrapRad, type Pt, type SwingTrack } from './deepMetrics';

const track = JSON.parse(landmarksRaw) as SwingTrack;
const golden = JSON.parse(expectedRaw) as { expected: Record<string, unknown>; tolerance: Record<string, number> };

/** Flatten nested objects and arrays to dotted keys: times.addressWindow.0, checks.tempo … */
function flatten(o: unknown, prefix = ''): Map<string, unknown> {
  const out = new Map<string, unknown>();
  if (o !== null && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) for (const [kk, vv] of flatten(v, prefix ? `${prefix}.${k}` : k)) out.set(kk, vv);
  } else out.set(prefix, o);
  return out;
}

/** The tolerance stored in expected.json for a key: an exact entry, or a "family.*" wildcard. */
function storedTolerance(key: string): number | undefined {
  if (key in golden.tolerance) return golden.tolerance[key];
  const family = key.split('.')[0];
  return golden.tolerance[`${family}.*`];
}

const expected = flatten(golden.expected);
const actual = flatten(analyseSwing(track));

describe('golden swing (spec 13.1)', () => {
  it('matches every golden number within the tolerances stored in expected.json', () => {
    const checked: string[] = [];
    for (const [key, want] of expected) {
      const tol = storedTolerance(key);
      if (tol === undefined) continue;
      checked.push(key);
      const got = actual.get(key);
      if (typeof want === 'boolean' || tol === 0) expect(got, key).toBe(want);
      else expect(Math.abs((got as number) - (want as number)), `${key}: got ${String(got)}, want ${String(want)} ±${tol}`).toBeLessThanOrEqual(tol);
    }
    // Every family the spec names is covered: times, timings, angles, head, hips, scale, checks, score.
    expect(checked).toEqual(expect.arrayContaining(['times.impact', 'tempo', 'spineDeg.address', 'leadKneeDeg.top', 'trailKneeDeg.impact', 'headMaxCm', 'hipTurnBackDeg', 'hipsOpenAtImpactDeg', 'pxPerCm', 'score', 'checks.tempo']));
    // 8 times, 3 timings, 9 angles, head, 2 hips, scale, score and 9 checks carry a stored tolerance.
    expect(checked).toHaveLength(34);
  });

  it('scores 3 of 9, passing set-up, head and back knee only', () => {
    const r = analyseSwing(track);
    expect(r.score).toBe(3);
    expect(Object.entries(r.checks).filter(([, ok]) => ok).map(([k]) => k)).toEqual(['setupBend', 'headSteady', 'trailKneeLoads']);
  });

  // The app's maths is a line-by-line port of reference_metrics.py, so on the same inputs it should
  // agree to the 3 decimal places the reference printed, not just within the phone tolerances.
  it('reproduces the reference script to its printed precision', () => {
    for (const [key, want] of expected) {
      const got = actual.get(key);
      if (typeof want === 'number') expect(Math.abs((got as number) - want), `${key}: got ${String(got)}, want ${want}`).toBeLessThanOrEqual(0.0015);
      else expect(got, key).toEqual(want);
    }
  });
});

describe('series helpers', () => {
  it('centredMean pads the ends by repeating them', () => {
    expect(centredMean([1, 2, 3, 10], 3)).toEqual([(1 + 1 + 2) / 3, 2, 5, (3 + 10 + 10) / 3]);
  });
  it('unwrapRad removes jumps of more than half a turn', () => {
    const got = unwrapRad([3.1, -3.1, -3.0]);
    expect(got[1]).toBeCloseTo(-3.1 + 2 * Math.PI, 10);
    expect(got[2]).toBeCloseTo(-3.0 + 2 * Math.PI, 10);
  });
});

describe('finding the swing (spec 2)', () => {
  // Coarse pass: every third frame of a 300-frame (10 s) clip at 30 fps, 1920 px tall.
  const coarse = (upFrom: number, upTo: number, opts: { frames?: number; gap?: number[]; glitch?: number[] } = {}) =>
    Array.from({ length: Math.ceil((opts.frames ?? 300) / 3) }, (_, k) => {
      const frame = k * 3;
      if (opts.gap?.includes(frame)) return { frame, hands: null, shoulders: null };
      const up = (frame >= upFrom && frame <= upTo) || opts.glitch?.includes(frame);
      return { frame, hands: [500, up ? 700 : 1100] as Pt, shoulders: [520, 800] as Pt };
    });

  it('finds one swing and pads it 2.5 s before and 2.0 s after', () => {
    expect(findSwingWindows(coarse(120, 180), 30, 1920, 300)).toEqual([{ firstUpFrame: 120, lastUpFrame: 180, startFrame: 45, endFrame: 240 }]);
  });
  it('clips the window to the clip', () => {
    expect(findSwingWindows(coarse(30, 297), 30, 1920, 300)).toEqual([{ firstUpFrame: 30, lastUpFrame: 297, startFrame: 0, endFrame: 299 }]);
  });
  it('finds each swing in a clip with several', () => {
    const two = coarse(60, 90).map((s, k) => (s.frame >= 210 && s.frame <= 240 ? coarse(210, 240)[k] : s));
    expect(findSwingWindows(two, 30, 1920, 300).map((w) => [w.firstUpFrame, w.lastUpFrame])).toEqual([
      [60, 90],
      [210, 240],
    ]);
  });
  it('ignores a one-frame glitch and bridges one frame with no pose', () => {
    const w = findSwingWindows(coarse(120, 180, { glitch: [30], gap: [150] }), 30, 1920, 300);
    expect(w.map((x) => [x.firstUpFrame, x.lastUpFrame])).toEqual([[120, 180]]);
  });
  it('scales the 50 px shoulder margin by frame height', () => {
    const near = [0, 3, 6, 9].map((frame) => ({ frame, hands: [500, 830] as Pt, shoulders: [520, 800] as Pt })); // 30 px below
    expect(findSwingWindows(near, 30, 1920, 12)).toHaveLength(1); // margin 50 px: counts as up
    expect(findSwingWindows(near, 30, 960, 12)).toHaveLength(0); // margin 25 px: not up
  });
  it('lists every frame the fine pass must track, once', () => {
    expect(fineFrames([{ firstUpFrame: 0, lastUpFrame: 0, startFrame: 2, endFrame: 5 }, { firstUpFrame: 0, lastUpFrame: 0, startFrame: 4, endFrame: 7 }])).toEqual([2, 3, 4, 5, 6, 7]);
  });
  it('flags a window where more than 20% of frames have no pose', () => {
    expect(tooManyMissing([[1, 1], null, [1, 1], [1, 1], [1, 1]])).toBe(false); // exactly 20%
    expect(tooManyMissing([[1, 1], null, null, [1, 1], [1, 1]])).toBe(true);
  });
});
