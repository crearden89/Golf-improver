/**
 * The pure half of the pipeline (run.ts does the browser half): the golfer's box, the feet, the
 * ground patch for camera shake, the landmarks kept for drawing, and measuring a swing window from
 * what the fine pass kept. Unit-tested on the golden clip; run.ts only captures frames and wires up.
 */
import {
  JOINTS_2D,
  JOINTS_WORLD,
  MeasureError,
  NO_SWING,
  SlowMotionError,
  WHOLE_BODY,
  addressFrames,
  analyseSwing,
  centredMean,
  combineScale,
  fillGaps,
  findUprightFrame,
  legsHeightPx,
  measureSwing,
  poseImpactTime,
  tooManyMissing,
  uprightHeightAtAddress,
  type Joint2D,
  type JointWorld,
  type Pt,
  type Pt3,
  type SwingTrack,
  type SwingWindow,
} from '../../domain/deepMetrics';
import type { DeepSwing, Handedness } from '../../domain/types';
import { impactFromBall } from './ball';
import { combineShifts, smoothRolls, type Box } from './camera';
import { rmsPeakTime } from './video';

/**
 * The golfer's joints with 6% of their height added on every side, inside the frame: it keeps the
 * ball search off the golfer's shoes and the grass-line search off their body (spec 4 and 7).
 */
export function golferBox(points: Partial<Record<Joint2D, Pt>>, frameW: number, frameH: number): Box | null {
  const pts = Object.values(points).filter((p): p is Pt => !!p);
  if (pts.length === 0) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const pad = 0.06 * (Math.max(...ys) - Math.min(...ys));
  return {
    x0: Math.max(0, Math.min(...xs) - pad),
    y0: Math.max(0, Math.min(...ys) - pad),
    x1: Math.min(frameW, Math.max(...xs) + pad),
    y1: Math.min(frameH, Math.max(...ys) + pad),
  };
}

export function lineYAt(line: { slope: number; intercept: number }, x: number): number {
  return line.slope * x + line.intercept;
}

/**
 * spec 4: with no ball to stand beside, a 270 × 300 px patch of ground (at 1920 px tall) low in the
 * frame on the side away from the golfer, where there is usually only mat or grass (ruling).
 */
export function fallbackMatBox(golfer: Box, frameW: number, frameH: number): Box {
  const s = frameH / 1920;
  const w = Math.round(270 * s);
  const h = Math.round(300 * s);
  const margin = Math.round(0.04 * frameH);
  const golferRight = (golfer.x0 + golfer.x1) / 2 > frameW / 2;
  const x0 = golferRight ? Math.max(0, Math.min(margin, golfer.x0 - w)) : Math.min(frameW - w, Math.max(frameW - margin - w, golfer.x1));
  const y0 = frameH - margin - h;
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

/**
 * spec "Data model": landmarks for drawing are smoothed like the measurements (gaps filled, centred
 * 3-frame mean), rounded to 0.1 px, and left empty on frames where no pose was found.
 */
export function drawingSeries(series: (Pt | null)[]): (Pt | null)[] {
  if (series.every((p) => p === null)) return series.map(() => null);
  const filled = fillGaps(series);
  const xs = centredMean(filled.map((p) => p[0]), 3);
  const ys = centredMean(filled.map((p) => p[1]), 3);
  const r = (v: number) => Math.round(v * 10) / 10;
  return series.map((p, i) => (p ? [r(xs[i]), r(ys[i])] : null));
}

// ---------------------------------------------------------------------------------------------
// Measuring one swing window (spec 4–7) from what the fine pass kept. Pure: the two things only a
// browser can do (decode the sound, run the segmentation mask on one frame) are passed in.

/** What the fine pass keeps from one frame (spec 1: the landmarks and a few pixels' worth, never the frame). */
export interface FrameCapture {
  pose: { points: Partial<Record<Joint2D, Pt>>; world: Record<JointWorld, Pt3> } | null;
  /** spec 4: the grass line in this frame, when found. */
  grass: { slope: number; intercept: number; rollRad: number } | null;
  /** spec 7: the ball on the mat in this frame, when seen. */
  ball: Pt | null;
  /** spec 4: how far the patch of mat has moved since it was taken (the first frame with a golfer); null with no patch. */
  matShift: Pt | null;
}

/** One swing window's frames, in order, from window.startFrame to window.endFrame. */
export interface WindowCapture {
  window: SwingWindow;
  frames: FrameCapture[];
  /** How the ball was found: by its colour, or from the golfer's tap. */
  ballColour: DeepSwing['ball']['colour'];
}

export interface ClipFacts {
  fps: number;
  frameWidth: number;
  frameHeight: number;
  handedness: Handedness;
  heightCm: number;
}

export interface MeasureIo {
  /** The clip's sound, decoded once (spec 5.5); null when it has none that can be read. */
  audio: { samples: Float32Array; sampleRate: number } | null;
  /** spec 5.1a: the top of the head on a clip frame, from the segmentation mask; headX is the ear midpoint's x. */
  crownY(frame: number, headX: number): Promise<number | null>;
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const meanPt = (pts: Pt[]): Pt => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
const round1 = (p: Pt): Pt => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
const isPt = (p: Pt | null): p is Pt => p !== null;

/** The window's joint series, the tilt, and a first scale from the legs: what every later step starts from. */
function firstLook(capture: WindowCapture, clip: ClipFacts) {
  const { window: w, frames } = capture;
  if (frames.length !== w.endFrame - w.startFrame + 1) throw new Error('The capture does not cover its window.');
  const start = w.startFrame;
  const poses = frames.map((f) => f.pose);
  // spec "Errors": no pose in more than 20% of the swing's frames.
  if (tooManyMissing(poses)) throw new MeasureError(WHOLE_BODY);
  const landmarks: Partial<Record<Joint2D, (Pt | null)[]>> = {};
  for (const j of JOINTS_2D) {
    const s = poses.map((p) => p?.points[j] ?? null);
    if (s.some(isPt)) landmarks[j] = s;
  }
  const world = Object.fromEntries(JOINTS_WORLD.map((j) => [j, poses.map((p) => p?.world[j] ?? null)])) as Record<JointWorld, (Pt3 | null)[]>;
  // spec 4: the tilt, smoothed; the clip's median where a frame had no grass line.
  const roll = smoothRolls(frames.map((f) => f.grass?.rollRad ?? null));
  // A first shake estimate from the mat alone, for finding address; any fixed reference measures the same.
  const matOnly = combineShifts(
    frames.map(() => null),
    frames.map((f) => f.matShift),
  );
  // spec 5.1b: a first height from the legs before the hands go up, to find the address window (5.3),
  // then the legs at address.
  const before = range(start, Math.max(start + 1, w.firstUpFrame));
  const track: SwingTrack = {
    ...clip,
    startFrame: start,
    heightPxAtAddress: legsHeightPx(landmarks, before, start),
    landmarks,
    world,
    cameraRollRad: roll.rollRad,
    cameraShiftPx: matOnly,
    ballLastOnMatTime: null,
    ballFirstGoneTime: null,
    audioPeakTime: null,
  };
  const address = addressFrames(track);
  track.heightPxAtAddress = legsHeightPx(landmarks, address, start);
  return { start, landmarks, world, roll, track, address };
}

/** spec 7: the frame to show when the golfer has to tap the ball: the middle of the address window. */
export function tapFrame(capture: WindowCapture, clip: ClipFacts): number {
  const { address } = firstLook(capture, clip);
  return address[Math.floor(address.length / 2)];
}

/** The nearest frame to `at` (window index) with a value, searching outwards. */
function nearest<T>(items: (T | null)[], at: number): T | null {
  for (let d = 0; d < items.length; d++) {
    const before = items[at - d];
    if (before !== undefined && before !== null) return before;
    const after = items[at + d];
    if (after !== undefined && after !== null) return after;
  }
  return null;
}

/**
 * spec 4: the shake relative to address. While the ball sits on the mat it is the fixed point
 * (shift = ball − ball at address); elsewhere the mat patch, re-measured from address.
 */
function shakeFromAddress(capture: WindowCapture, address: number[], start: number) {
  const idx = address.map((f) => f - start);
  const mid = idx[Math.floor(idx.length / 2)];
  const mat = capture.frames.map((f) => f.matShift);
  const matAtAddress = idx.map((i) => mat[i]).filter(isPt);
  const matRef = matAtAddress.length ? meanPt(matAtAddress) : nearest(mat, mid);
  const matRel = mat.map((m): Pt | null => (m && matRef ? [m[0] - matRef[0], m[1] - matRef[1]] : null));

  const balls = capture.frames.map((f) => f.ball);
  const ballsAtAddress = idx.map((i) => balls[i]).filter(isPt);
  let ballRef: Pt | null = null;
  if (ballsAtAddress.length) ballRef = meanPt(ballsAtAddress);
  else {
    // Seen only later: where it would have sat at address, taking out the camera's movement since.
    const k = balls.findIndex(isPt);
    if (k >= 0) {
      const shift = matRel[k] ?? [0, 0];
      ballRef = [balls[k]![0] - shift[0], balls[k]![1] - shift[1]];
    }
  }
  const ballRel = balls.map((b): Pt | null => (b && ballRef ? [b[0] - ballRef[0], b[1] - ballRef[1]] : null));
  return { shift: combineShifts(ballRel, matRel), ballRef };
}

/** spec 5.1a: the lowest heel or toe point (the ankles when the feet weren't found), with its x. */
export function feetPoint(points: Partial<Record<Joint2D, Pt>>): Pt | null {
  const pick = (joints: readonly Joint2D[]) =>
    joints.flatMap((j) => (points[j] ? [points[j]] : [])).reduce<Pt | null>((low, p) => (low === null || p[1] > low[1] ? p : low), null);
  return pick(['left_heel', 'right_heel', 'left_foot_index', 'right_foot_index']) ?? pick(['left_ankle', 'right_ankle']);
}

/** How far the feet sit below the grass line on a window frame, using the nearest frame's line. */
function feetBelowHorizon(capture: WindowCapture, i: number): { feetY: number; horizonY: number } | null {
  const pose = capture.frames[i]?.pose;
  const feet = pose ? feetPoint(pose.points) : null;
  const line = nearest(
    capture.frames.map((f) => f.grass),
    i,
  );
  return feet && line ? { feetY: feet[1], horizonY: lineYAt(line, feet[0]) } : null;
}

/**
 * spec 5.1a: the golfer's height from the upright frame after the finish, carried back to the
 * address depth. Null when there is no such frame, no mask, or no grass line to measure depth by.
 */
async function uprightHeightPx(capture: WindowCapture, clip: ClipFacts, look: ReturnType<typeof firstLook>, io: MeasureIo): Promise<number | null> {
  const { start, landmarks, track, address } = look;
  const finish = measureSwing(track).frames.finish - start;
  const u = findUprightFrame(landmarks, finish, clip.fps, clip.frameHeight);
  if (u === null) return null;
  const up = feetBelowHorizon(capture, u);
  const atAddress = address.map((f) => feetBelowHorizon(capture, f - start)).filter((x) => x !== null);
  const ears = [landmarks.left_ear?.[u], landmarks.right_ear?.[u]];
  if (!up || atAddress.length === 0 || !ears[0] || !ears[1]) return null;
  const crown = await io.crownY(start + u, (ears[0][0] + ears[1][0]) / 2);
  if (crown === null) return null;
  const addr = { feetY: atAddress.reduce((s, x) => s + x.feetY, 0) / atAddress.length, horizonY: atAddress.reduce((s, x) => s + x.horizonY, 0) / atAddress.length };
  if (up.feetY - crown <= 0 || up.feetY - up.horizonY <= 0 || addr.feetY - addr.horizonY <= 0) return null;
  return uprightHeightAtAddress(up.feetY - crown, addr, up);
}

/** Measure one swing window and keep what the results, the coach player and the report need (spec 4–7, "Data model"). */
export async function measureWindow(capture: WindowCapture, clip: ClipFacts, io: MeasureIo): Promise<DeepSwing> {
  const look = firstLook(capture, clip);
  const { start, landmarks, roll, address } = look;
  const { shift, ballRef } = shakeFromAddress(capture, address, start);
  const track: SwingTrack = { ...look.track, cameraShiftPx: shift };

  // spec 5.5: impact from the ball, checked against the strike sound within ±0.3 s of it (or of the
  // body's impact when the ball wasn't followed off the mat).
  const balls = capture.frames.map((f) => f.ball);
  const ballImpact = impactFromBall(balls, start, clip.fps);
  const centreS = ballImpact ? (ballImpact.lastOnMatTime + ballImpact.firstGoneTime) / 2 : poseImpactTime(track);
  const audioPeakTime = io.audio ? rmsPeakTime(io.audio.samples, io.audio.sampleRate, centreS - 0.3, centreS + 0.3) : null;
  track.ballLastOnMatTime = ballImpact?.lastOnMatTime ?? null;
  track.ballFirstGoneTime = ballImpact?.firstGoneTime ?? null;
  track.audioPeakTime = audioPeakTime;

  // spec 5.1: the upright height when there is one, checked against the legs.
  const scale = combineScale(await uprightHeightPx(capture, clip, { ...look, track }, io), track.heightPxAtAddress);
  track.heightPxAtAddress = scale.heightPx;

  const { times, frames, impactSource, impactConfidence, checks, score, live, ...metrics } = analyseSwing(track);
  const finalAddress = addressFrames(track);
  const drawing: Partial<Record<Joint2D, (Pt | null)[]>> = {};
  for (const [j, s] of Object.entries(landmarks) as [Joint2D, (Pt | null)[]][]) drawing[j] = drawingSeries(s);
  const seen = balls.some(isPt);
  return {
    window: { startFrame: capture.window.startFrame, endFrame: capture.window.endFrame },
    keyFrames: { ...frames, address: [finalAddress[0], finalAddress[finalAddress.length - 1]] },
    times,
    metrics,
    checks,
    score,
    frames: drawing,
    live,
    ball: { address: ballRef ? round1(ballRef) : null, track: balls.map((b) => (b ? round1(b) : null)), colour: seen ? capture.ballColour : null },
    ballFlight: [],
    clubPath: null,
    impactSource,
    confidence: { level: roll.confidence, scale: scale.confidence, impact: impactConfidence },
    scaleMethod: scale.method,
  };
}

/**
 * Rulings (spec 6.9 and "Errors" don't cover a clip with several swings where some fail): keep the
 * swings that could be measured and skip the rest; report the first problem when none could be.
 * Slow motion always stops the run, because every swing in the clip was filmed the same way.
 */
export function keepMeasured(outcomes: (DeepSwing | MeasureError)[]): DeepSwing[] {
  const slow = outcomes.find((o) => o instanceof SlowMotionError);
  if (slow) throw slow;
  const swings = outcomes.filter((o): o is DeepSwing => !(o instanceof Error));
  if (swings.length === 0) throw outcomes.find((o) => o instanceof Error) ?? new MeasureError(NO_SWING);
  return swings;
}
