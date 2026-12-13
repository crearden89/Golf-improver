import { describe, expect, it } from 'vitest';
// Tests may read the golden files; the app never imports from docs/ (spec 13.1).
import landmarksRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.landmarks.json?raw';
import expectedRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.expected.json?raw';
import {
  addressFrames,
  analyseSwing,
  centredMean,
  combineScale,
  fineFrames,
  findSwingWindows,
  findUprightFrame,
  legsHeightPx,
  MeasureError,
  measureSwing,
  poseImpactTime,
  SlowMotionError,
  tooManyMissing,
  unwrapRad,
  uprightHeightAtAddress,
  type Joint2D,
  type Pt,
  type SwingTrack,
} from './deepMetrics';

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
  it('keeps one swing whole when the hands drop below the shoulder line through impact', () => {
    // Up at the top (90–120), down through impact for 0.7 s, up again in the finish (144–180).
    const s = coarse(90, 180).map((x) => (x.frame > 120 && x.frame < 144 ? { ...x, hands: [500, 1100] as Pt } : x));
    expect(findSwingWindows(s, 30, 1920, 300).map((w) => [w.firstUpFrame, w.lastUpFrame])).toEqual([[90, 180]]);
  });
  it('finds the golden swing as one swing from address to finish', () => {
    const mid = (a: Pt | null | undefined, b: Pt | null | undefined): Pt | null => (a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : null);
    const L = track.landmarks;
    const n = L.left_wrist!.length;
    const samples = Array.from({ length: Math.ceil(n / 3) }, (_, k) => ({
      frame: k * 3,
      hands: mid(L.left_wrist![k * 3], L.right_wrist![k * 3]),
      shoulders: mid(L.left_shoulder![k * 3], L.right_shoulder![k * 3]),
    }));
    const windows = findSwingWindows(samples, track.fps, track.frameHeight, n);
    expect(windows).toHaveLength(1);
    // Address (9.8 s, frame 294) to finish (15.233 s, frame 457) sit inside the one window.
    expect(windows[0].startFrame).toBeLessThanOrEqual(294);
    expect(windows[0].endFrame).toBeGreaterThanOrEqual(457);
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

describe('scale (spec 5.1)', () => {
  const golden = (frame: number) => frame; // the golden series start at clip frame 0
  it('finds the address window the same way the measurement does', () => {
    const A = addressFrames(track);
    expect(A).toHaveLength(15);
    expect(A[0]).toBe(golden(294)); // 9.8 s
    expect(A[14]).toBe(golden(308)); // 10.267 s
  });
  it('measures height from the legs at address: thigh ÷ 0.191 and shin ÷ 0.200, both legs', () => {
    // The session's leg method gave 1125 px, within 1% of the upright method's 1132.4 px.
    const px = legsHeightPx(track.landmarks, addressFrames(track));
    expect(Math.abs(px - 1132.4) / 1132.4).toBeLessThan(0.01);
  });
  it('carries the upright height back to the address depth', () => {
    // Session: 968 px upright; feet 708.9 px below the grass line at address against 606 px upright.
    expect(uprightHeightAtAddress(968, { feetY: 1546.5, horizonY: 837.6 }, { feetY: 1404, horizonY: 798 })).toBeCloseTo(1132.4, 1);
  });
  it('uses the upright height unless the legs disagree by more than 8%, then the mean, marked low', () => {
    expect(combineScale(1132.4, 1127.4)).toEqual({ heightPx: 1132.4, confidence: 'normal', method: 'upright' });
    expect(combineScale(1000, 1080)).toEqual({ heightPx: 1000, confidence: 'normal', method: 'upright' }); // exactly 8%
    expect(combineScale(1000, 1081)).toEqual({ heightPx: 1040.5, confidence: 'low', method: 'both' });
    expect(combineScale(null, 1127.4)).toEqual({ heightPx: 1127.4, confidence: 'normal', method: 'legs' });
  });
  it('finds a still, upright frame after the finish with the hands down', () => {
    // The session measured the upright golfer between 16.8 and 17.8 s (frames 504–534).
    const f = findUprightFrame(track.landmarks, 457, 30, 1920)!;
    expect(f).toBeGreaterThanOrEqual(504);
    expect(f).toBeLessThanOrEqual(534);
  });
  it('finds no upright frame when the golfer never stands still', () => {
    // Drift the whole body 2 px a frame after the finish: 28 px in half a second.
    const moving = Object.fromEntries(
      Object.entries(track.landmarks).map(([j, s]) => [j, s!.map((p, i) => (p && i > 457 ? ([p[0] + 2 * (i - 457), p[1]] as Pt) : p))]),
    ) as Partial<Record<Joint2D, (Pt | null)[]>>;
    expect(findUprightFrame(moving, 457, 30, 1920)).toBeNull();
  });
});

describe('impact without the ball (spec 5.5 and "Errors")', () => {
  it('comes from the ball when it was followed off the mat', () => {
    const m = measureSwing(track);
    expect(m.impactSource).toBe('ball');
    expect(m.impactConfidence).toBe('normal'); // the sound was 0.015 s away
  });
  it('is marked low when the sound is more than 0.1 s from the ball', () => {
    expect(measureSwing({ ...track, audioPeakTime: 13.9 }).impactConfidence).toBe('low');
  });
  it('uses the strike sound alone when the ball was never found, marked low', () => {
    const m = measureSwing({ ...track, ballLastOnMatTime: null, ballFirstGoneTime: null });
    expect(m.impactSource).toBe('audio');
    expect(m.impactConfidence).toBe('low');
    expect(m.times.impact).toBeCloseTo(13.765, 9);
    expect(m.frames.impact).toBe(412); // the frame the strike happens in
    expect(m.times.audioImpactGap).toBeNull();
  });
  it('falls back to the hands passing back through their address position, marked low', () => {
    const m = measureSwing({ ...track, ballLastOnMatTime: null, ballFirstGoneTime: null, audioPeakTime: null });
    expect(m.impactSource).toBe('pose');
    expect(m.impactConfidence).toBe('low');
    expect(Math.abs(m.times.impact - 13.75)).toBeLessThanOrEqual(0.07);
  });
  it('gives the pose estimate on its own, to centre the search for the strike sound', () => {
    expect(Math.abs(poseImpactTime(track) - 13.75)).toBeLessThanOrEqual(0.07);
  });
  it('stops on a clip that looks like slow motion: takeaway to impact over 5 s', () => {
    // The golden swing read at 10 fps: the same frames, three times as long.
    const slow = { ...track, fps: 10, ballLastOnMatTime: track.ballLastOnMatTime! * 3, ballFirstGoneTime: track.ballFirstGoneTime! * 3, audioPeakTime: null };
    expect(() => measureSwing(slow)).toThrow('This looks like a slow-motion clip. Deep analysis needs normal speed. Film at normal speed and try again.');
    // Its own kind of error: slow motion stops the whole run, even when another swing could be measured.
    let caught: unknown;
    try {
      measureSwing(slow);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SlowMotionError);
    expect(caught).toBeInstanceOf(MeasureError);
  });
});

describe('live numbers for the coach player (spec 11)', () => {
  const m = measureSwing(track);
  const n = track.cameraRollRad.length;
  // Saved rounded to 0.1, so each can sit up to 0.05 from the unrounded key-moment value.
  const near = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThanOrEqual(0.05 + 1e-9);
  const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it('has one value per frame for each live number, rounded to 0.1', () => {
    expect(Object.keys(m.live).sort()).toEqual(['headCm', 'hipTurnDeg', 'leadKneeDeg', 'spineDeg', 'trailKneeDeg']);
    for (const series of Object.values(m.live)) {
      expect(series).toHaveLength(n);
      for (const v of series) expect(v).toBe(Math.round(v * 10) / 10);
    }
  });

  it('never saves −0, which a backup file would bring back as 0', () => {
    for (const series of Object.values(m.live)) expect(series.filter((v: number) => Object.is(v, -0))).toEqual([]);
  });

  it('agrees with the measures at the key moments', () => {
    const { takeaway, top, impact } = m.frames;
    const address = span(Math.round(m.times.addressWindow[0] * track.fps), Math.round(m.times.addressWindow[1] * track.fps));
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    near(m.live.spineDeg[top], m.spineDeg.top);
    near(m.live.spineDeg[impact], m.spineDeg.impact);
    near(mean(address.map((k) => m.live.spineDeg[k])), m.spineDeg.address);
    near(m.live.leadKneeDeg[impact], m.leadKneeDeg.impact);
    near(m.live.trailKneeDeg[top], m.trailKneeDeg.top);
    near(Math.max(...span(takeaway, impact).map((k) => m.live.headCm[k])), m.headMaxCm);
    near(m.live.headCm[impact], m.headAtImpactCm);
    // Hip turn: + is turned back, − is open toward the target.
    near(Math.max(...span(takeaway, top).map((k) => m.live.hipTurnDeg[k])), m.hipTurnBackDeg);
    near(m.live.hipTurnDeg[impact], -m.hipsOpenAtImpactDeg);
  });
});
