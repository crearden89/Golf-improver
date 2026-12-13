import { describe, expect, it } from 'vitest';
import type { Joint2D, Pt } from '../../domain/deepMetrics';
import { drawingSeries, fallbackMatBox, feetPoint, golferBox, lineYAt } from './assemble';

describe("the golfer's box", () => {
  it('spans the joints with 6% of the body height on every side, inside the frame', () => {
    const points: Partial<Record<Joint2D, Pt>> = { nose: [600, 700], left_ankle: [800, 1700], right_wrist: [500, 1100] };
    // Body 1000 px tall: 60 px on every side.
    expect(golferBox(points, 1080, 1920)).toEqual({ x0: 440, y0: 640, x1: 860, y1: 1760 });
    expect(golferBox({ nose: [20, 30], left_ankle: [1070, 1900] }, 1080, 1920)).toEqual({ x0: 0, y0: 0, x1: 1080, y1: 1920 });
  });
  it('is unknown with no joints', () => {
    expect(golferBox({}, 1080, 1920)).toBeNull();
  });
});

describe('where the feet are (spec 5.1a)', () => {
  it('takes the lowest heel or toe point, with its x for the grass line', () => {
    expect(feetPoint({ left_heel: [700, 1500], right_foot_index: [760, 1520], left_ankle: [700, 1580] })).toEqual([760, 1520]);
  });
  it('falls back to the ankles when the heels and toes are missing', () => {
    expect(feetPoint({ left_ankle: [700, 1480], right_ankle: [760, 1470] })).toEqual([700, 1480]);
    expect(feetPoint({})).toBeNull();
  });
});

describe('the grass line at a point', () => {
  it('reads y off the fitted line', () => {
    expect(lineYAt({ slope: 0.5, intercept: 100 }, 40)).toBe(120);
  });
});

describe('a patch of ground when the ball was not found (spec 4)', () => {
  it('sits low in the frame, on the side away from the golfer', () => {
    const golferRight = fallbackMatBox({ x0: 500, y0: 600, x1: 900, y1: 1800 }, 1080, 1920);
    expect(golferRight.x1).toBeLessThan(500);
    expect(golferRight.x1 - golferRight.x0).toBe(270);
    expect(golferRight.y1 - golferRight.y0).toBe(300);
    expect(golferRight.y1).toBeLessThanOrEqual(1920);
    expect(golferRight.y0).toBeGreaterThan(1920 / 2);
    const golferLeft = fallbackMatBox({ x0: 100, y0: 600, x1: 500, y1: 1800 }, 1080, 1920);
    expect(golferLeft.x0).toBeGreaterThan(500);
    expect(golferLeft.x1).toBeLessThanOrEqual(1080);
  });
});

describe('landmarks kept for drawing (spec "Data model")', () => {
  it('smooths over 3 frames, rounds to 0.1 px and keeps the frames with no pose empty', () => {
    const s: (Pt | null)[] = [[10.04, 20], [13, 23], null, [19, 29]];
    // The gap is filled for the smoothing only: [16, 26] between its neighbours.
    expect(drawingSeries(s)).toEqual([
      [11, 21],
      [13, 23],
      null,
      [18, 28],
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
// Measuring one swing window from what the fine pass kept (spec 4–7), on the golden clip.

// Tests may read the golden files; the app never imports from docs/ (spec 13.1).
import landmarksRaw from '../../../docs/deep-analysis/golden/cam-2026-12-13.landmarks.json?raw';
import expectedRaw from '../../../docs/deep-analysis/golden/cam-2026-12-13.expected.json?raw';
import { JOINTS_2D, JOINTS_WORLD, MeasureError, SlowMotionError, findSwingWindows, type SwingTrack } from '../../domain/deepMetrics';
import type { DeepSwing } from '../../domain/types';
import { keepMeasured, measureWindow, tapFrame, type ClipFacts, type FrameCapture, type MeasureIo, type WindowCapture } from './assemble';

const g = JSON.parse(landmarksRaw) as SwingTrack & { ballOnMat: Record<string, Pt> };
const golden = JSON.parse(expectedRaw) as { expected: Record<string, unknown>; tolerance: Record<string, number> };
const FRAMES = g.cameraRollRad.length;
const clipFacts: ClipFacts = { fps: g.fps, frameWidth: g.frameWidth, frameHeight: g.frameHeight, handedness: g.handedness, heightCm: g.heightCm };

const midOf = (a: Pt | null | undefined, b: Pt | null | undefined): Pt | null => (a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : null);
const L = g.landmarks;
const [goldenWindow] = findSwingWindows(
  Array.from({ length: Math.ceil(FRAMES / 3) }, (_, k) => ({
    frame: k * 3,
    hands: midOf(L.left_wrist![k * 3], L.right_wrist![k * 3]),
    shoulders: midOf(L.left_shoulder![k * 3], L.right_shoulder![k * 3]),
  })),
  g.fps,
  g.frameHeight,
  FRAMES,
);

/** The golden clip's lowest ankle (it has no heel or toe points) on a frame, as the feet. */
const goldenFeetY = (f: number) => Math.max(L.left_ankle![f]![1], L.right_ankle![f]![1]);
const ADDRESS = Array.from({ length: 15 }, (_, k) => 294 + k);
const FEET_ADDRESS_Y = ADDRESS.reduce((s, f) => s + goldenFeetY(f), 0) / ADDRESS.length;

/**
 * What the fine pass would have kept on the golden clip: the session's joints, tilt and ball, and
 * the session's shake as if block-matched against the window's first frame. The grass line is
 * drawn flat at the heights the session measured (scaleNote: the feet 708.9 px below it at address
 * and 606 px when upright); the tilt itself comes from rollRad.
 */
function goldenCapture(edit: (f: number, c: FrameCapture) => FrameCapture = (_f, c) => c): WindowCapture {
  const { startFrame, endFrame } = goldenWindow;
  const frames: FrameCapture[] = [];
  for (let f = startFrame; f <= endFrame; f++) {
    const points = Object.fromEntries(JOINTS_2D.flatMap((j) => (L[j]?.[f] ? [[j, L[j][f]]] : [])));
    const world = Object.fromEntries(JOINTS_WORLD.map((j) => [j, g.world[j][f]]));
    const horizonY = f < 470 ? FEET_ADDRESS_Y - 708.9 : goldenFeetY(f) - 606;
    const s0 = g.cameraShiftPx[startFrame];
    frames.push(
      edit(f, {
        pose: { points, world } as FrameCapture['pose'],
        grass: { slope: 0, intercept: horizonY, rollRad: g.cameraRollRad[f] },
        ball: g.ballOnMat[String(f)] ?? null,
        matShift: [g.cameraShiftPx[f][0] - s0[0], g.cameraShiftPx[f][1] - s0[1]],
      }),
    );
  }
  return { window: goldenWindow, frames, ballColour: 'yellow' };
}

/** A quiet clip with one sharp strike at 13.765 s, like the golden clip's sound. */
function strikeAudio(atS: number | null): MeasureIo['audio'] {
  const sampleRate = 8000;
  const samples = new Float32Array(Math.ceil((FRAMES / g.fps) * sampleRate));
  let seed = 1;
  for (let i = 0; i < samples.length; i++) {
    seed = (seed * 16807) % 2147483647;
    samples[i] = ((seed / 2147483647) * 2 - 1) * 0.01;
  }
  if (atS !== null) for (let i = Math.round((atS - 0.005) * sampleRate); i < Math.round((atS + 0.005) * sampleRate); i++) samples[i] = 0.8;
  return { samples, sampleRate };
}

const noCrown: MeasureIo['crownY'] = async () => null;

/** The DeepSwing laid out like the golden expected.json, to compare key by key. */
function asExpectedShape(s: DeepSwing) {
  const { address: _address, ...frames } = s.keyFrames;
  return { ...s.metrics, times: s.times, frames, checks: s.checks, score: s.score };
}
function flatten(o: unknown, prefix = ''): Map<string, unknown> {
  const out = new Map<string, unknown>();
  if (o !== null && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) for (const [kk, vv] of flatten(v, prefix ? `${prefix}.${k}` : k)) out.set(kk, vv);
  } else out.set(prefix, o);
  return out;
}
function expectGolden(s: DeepSwing) {
  const got = flatten(asExpectedShape(s));
  let checked = 0;
  for (const [key, want] of flatten(golden.expected)) {
    const tol = golden.tolerance[key] ?? golden.tolerance[`${key.split('.')[0]}.*`];
    if (tol === undefined) continue;
    checked++;
    if (typeof want === 'boolean' || tol === 0) expect(got.get(key), key).toBe(want);
    else expect(Math.abs((got.get(key) as number) - (want as number)), `${key}: got ${String(got.get(key))}, want ${String(want)} ±${tol}`).toBeLessThanOrEqual(tol);
  }
  expect(checked).toBe(34);
}

describe('measuring one swing window (spec 4–7), golden clip', () => {
  it('reproduces the golden numbers from the legs when no upright frame can be measured', async () => {
    const s = await measureWindow(goldenCapture(), clipFacts, { audio: strikeAudio(13.765), crownY: noCrown });
    expectGolden(s);
    expect(s.scaleMethod).toBe('legs');
    expect(s.confidence).toEqual({ level: 'normal', scale: 'normal', impact: 'normal' });
    expect(s.impactSource).toBe('ball');
    expect(s.times.audioImpactGap!).toBeCloseTo(0.015, 3);
  });

  it('reproduces the session’s scale from the upright frame and the depth ratio (spec 5.1a)', async () => {
    const asked: [number, number][] = [];
    const crownY: MeasureIo['crownY'] = async (frame, headX) => {
      asked.push([frame, headX]);
      return goldenFeetY(frame) - 968; // the session's crown-to-heel height when upright
    };
    const s = await measureWindow(goldenCapture(), clipFacts, { audio: strikeAudio(13.765), crownY });
    expect(asked).toHaveLength(1);
    const [frame, headX] = asked[0];
    expect(frame).toBeGreaterThanOrEqual(504); // 16.8 s
    expect(frame).toBeLessThanOrEqual(534); // 17.8 s
    expect(headX).toBeCloseTo((L.left_ear![frame]![0] + L.right_ear![frame]![0]) / 2, 6);
    expect(s.scaleMethod).toBe('upright');
    expect(s.metrics.pxPerCm).toBeCloseTo(6.191, 2);
    expectGolden(s);
  });

  it('keeps what the coach player and the report draw from', async () => {
    const s = await measureWindow(goldenCapture(), clipFacts, { audio: null, crownY: noCrown });
    const n = goldenWindow.endFrame - goldenWindow.startFrame + 1;
    expect(s.window).toEqual({ startFrame: goldenWindow.startFrame, endFrame: goldenWindow.endFrame });
    expect(s.keyFrames.address).toEqual([294, 308]);
    expect(s.keyFrames.impact).toBe(412);
    // Joints for drawing: one entry per window frame, smoothed, in video pixels (not levelled).
    expect(s.frames.left_wrist).toEqual(drawingSeries(L.left_wrist!.slice(goldenWindow.startFrame, goldenWindow.endFrame + 1)));
    expect(s.frames.left_heel).toBeUndefined(); // never tracked on this clip
    // The ball: where it sat at address, and each frame it was seen on the mat.
    expect(s.ball.colour).toBe('yellow');
    expect(s.ball.track).toHaveLength(n);
    expect(s.ball.track[285 - goldenWindow.startFrame]).toEqual([371.1, 1473.2]);
    expect(s.ball.track[413 - goldenWindow.startFrame]).toBeNull();
    const atAddress = ADDRESS.map((f) => g.ballOnMat[String(f)]);
    expect(s.ball.address![0]).toBeCloseTo(atAddress.reduce((t, p) => t + p[0], 0) / atAddress.length, 1);
    expect(s.ball.address![1]).toBeCloseTo(atAddress.reduce((t, p) => t + p[1], 0) / atAddress.length, 1);
    expect(s.ballFlight).toEqual([]);
    expect(s.clubPath).toBeNull();
    // spec 11: the live numbers, one per window frame, kept apart from the nine checks' values.
    expect(s.live.spineDeg).toHaveLength(n);
    expect(s.live.headCm[s.keyFrames.impact - goldenWindow.startFrame]).toBeCloseTo(s.metrics.headAtImpactCm, 1);
    expect(s.metrics).not.toHaveProperty('live');
    // Without the sound, the ball alone sets impact, still with normal confidence.
    expect(s.times.audioImpactGap).toBeNull();
    expect(s.confidence.impact).toBe('normal');
  });

  it('marks the tilt low when no grass line was found anywhere', async () => {
    const s = await measureWindow(goldenCapture((_f, c) => ({ ...c, grass: null })), clipFacts, { audio: null, crownY: noCrown });
    expect(s.confidence.level).toBe('low');
    expect(s.scaleMethod).toBe('legs'); // no horizon, so no depth ratio
  });

  it('falls back to the strike sound when the ball was never found (spec "Errors")', async () => {
    const capture = { ...goldenCapture((_f, c) => ({ ...c, ball: null })), ballColour: null };
    const s = await measureWindow(capture, clipFacts, { audio: strikeAudio(13.765), crownY: noCrown });
    expect(s.impactSource).toBe('audio');
    expect(s.confidence.impact).toBe('low');
    expect(s.times.impact).toBeCloseTo(13.765, 3);
    expect(s.ball).toMatchObject({ address: null, colour: null });
    expect(s.score).toBe(3); // the ball checks still run
  });

  it('falls back to the body when there is no ball and no strike sound', async () => {
    const capture = { ...goldenCapture((_f, c) => ({ ...c, ball: null })), ballColour: null };
    const s = await measureWindow(capture, clipFacts, { audio: strikeAudio(null), crownY: noCrown });
    expect(s.impactSource).toBe('pose');
    expect(s.confidence.impact).toBe('low');
    expect(Math.abs(s.times.impact - 13.75)).toBeLessThanOrEqual(0.07);
  });

  it('stops when the body was missing from more than 20% of the frames', async () => {
    const capture = goldenCapture((f, c) => (f % 4 === 0 ? { ...c, pose: null } : c));
    await expect(measureWindow(capture, clipFacts, { audio: null, crownY: noCrown })).rejects.toThrow(
      'We couldn’t see your whole body. Film with your head to your feet in the frame.',
    );
  });

  it('asks for the ball to be tapped on the middle of the address window (spec 7)', () => {
    expect(tapFrame(goldenCapture((_f, c) => ({ ...c, ball: null })), clipFacts)).toBe(301);
  });
});

describe('a clip with more than one swing window (spec 6.9 and "Errors")', () => {
  const swing = { score: 3 } as DeepSwing;
  const whole = new MeasureError('We couldn’t see your whole body. Film with your head to your feet in the frame.');
  const slow = new SlowMotionError('This looks like a slow-motion clip.');
  it('keeps the swings it could measure and skips the rest', () => {
    expect(keepMeasured([whole, swing])).toEqual([swing]);
  });
  it('reports the first problem when no swing could be measured', () => {
    expect(() => keepMeasured([whole, new MeasureError('We couldn’t find a swing in this clip.')])).toThrow(whole);
  });
  it('always stops on slow motion, even when another swing was measured', () => {
    expect(() => keepMeasured([swing, slow])).toThrow(slow);
  });
});
