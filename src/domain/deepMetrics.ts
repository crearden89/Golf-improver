import type { Handedness } from './types';
import { sides } from './handedness';
import { countPassed, judgeChecks, type CheckResults, type CheckValues } from './deepChecks';

/**
 * Deep analysis measurements (spec sections 4–7): pure maths on tracked joints, no browser APIs.
 * A line-by-line port of docs/deep-analysis/reference-python/reference_metrics.py; the golden test
 * holds it to that script's numbers. Image pixels, y down.
 */

export type Pt = [number, number];
export type Pt3 = [number, number, number];

/** The MediaPipe pose landmarks the pipeline keeps (spec 3). */
export const JOINTS_2D = [
  'nose',
  'left_ear',
  'right_ear',
  'left_shoulder',
  'right_shoulder',
  'left_elbow',
  'right_elbow',
  'left_wrist',
  'right_wrist',
  'left_hip',
  'right_hip',
  'left_knee',
  'right_knee',
  'left_ankle',
  'right_ankle',
  'left_heel',
  'right_heel',
  'left_foot_index',
  'right_foot_index',
] as const;
export type Joint2D = (typeof JOINTS_2D)[number];

/** World landmarks kept for the hip turn (spec 3). */
export const JOINTS_WORLD = ['left_hip', 'right_hip', 'left_shoulder', 'right_shoulder'] as const;
export type JointWorld = (typeof JOINTS_WORLD)[number];

/** Everything the measurement needs for one swing window. The golden fixture has this shape. */
export interface SwingTrack {
  fps: number;
  frameWidth: number;
  frameHeight: number;
  handedness: Handedness;
  heightCm: number;
  /** The golfer's height in pixels at the address depth (spec 5.1). */
  heightPxAtAddress: number;
  /** Clip frame number of the first entry in every series; 0 when the series cover the whole clip. */
  startFrame?: number;
  /** 2D landmarks per frame in video pixels; null where no pose was found. Heels and toes are optional. */
  landmarks: Partial<Record<Joint2D, (Pt | null)[]>>;
  world: Record<JointWorld, (Pt3 | null)[]>;
  /** Phone tilt per frame (spec 4), radians. */
  cameraRollRad: number[];
  /** Camera shake per frame (spec 4), pixels, relative to address. */
  cameraShiftPx: Pt[];
  /**
   * spec 5.5: the ball's last frame on the mat and the first frame it is gone for good, in clip
   * seconds; null when the ball wasn't found or never left.
   */
  ballLastOnMatTime: number | null;
  ballFirstGoneTime: number | null;
  /** The strike sound's peak near impact, in clip seconds; null or missing when there was none. */
  audioPeakTime?: number | null;
}

/** Where the impact time came from (spec 5.5 and "Errors"). Only the ball gives normal confidence. */
export type ImpactSource = 'ball' | 'audio' | 'pose';
export type Confidence = 'normal' | 'low';

export interface SwingMeasures {
  pxPerCm: number;
  /** Clip seconds. */
  times: {
    takeaway: number;
    top: number;
    downswingStart: number;
    impact: number;
    finish: number;
    addressWindow: [number, number];
    /** Seconds between the ball's impact time and the strike sound; null when there was no sound. */
    audioImpactGap: number | null;
  };
  /** Clip frame numbers. */
  frames: { takeaway: number; top: number; downswingStart: number; impact: number; finish: number };
  impactSource: ImpactSource;
  impactConfidence: Confidence;
  backswingS: number;
  pauseS: number;
  downswingS: number;
  tempo: number;
  spineDeg: { address: number; top: number; impact: number };
  leadKneeDeg: { address: number; top: number; impact: number };
  trailKneeDeg: { address: number; top: number; impact: number };
  headMaxCm: number;
  headMaxTime: number;
  headAtImpactCm: number;
  hipTurnBackDeg: number;
  hipsOpenAtImpactDeg: number;
  trailKneeStraightenDeg: number;
  spineLossDeg: number;
  /** spec 11: the coach player's numbers on every frame of the track. */
  live: LiveSeries;
}

/** spec 11: live numbers for the coach player, one per frame, from the levelled points, rounded to 0.1. */
export interface LiveSeries {
  spineDeg: number[];
  leadKneeDeg: number[];
  trailKneeDeg: number[];
  /** How far the head is from where it was at address. */
  headCm: number[];
  /** + turned back, − open toward the target. Rough, like every hip number (spec 6). */
  hipTurnDeg: number[];
}

/** The measures without the times, frames and live series: what a saved swing keeps as its metrics. */
export type MeasureValues = Omit<SwingMeasures, 'times' | 'frames' | 'impactSource' | 'impactConfidence' | 'live'>;

export interface SwingResult extends SwingMeasures {
  checks: CheckResults;
  score: number;
}

/** A problem with the clip itself, in words the golfer can act on. */
export class MeasureError extends Error {}
/**
 * spec 5.5: the clip looks like slow motion. Its own kind, because it stops the whole run: the
 * other swings in the clip were filmed the same way, so their times would be wrong too.
 */
export class SlowMotionError extends MeasureError {}

export const WHOLE_BODY = 'We couldn’t see your whole body. Film with your head to your feet in the frame.';

const DEG = 180 / Math.PI;

/** spec 3: centred moving mean of odd width n, ends padded by repeating (numpy cumsum form, as the reference). */
export function centredMean(a: number[], n: number): number[] {
  const k = Math.floor(n / 2);
  const pad = [...Array<number>(k).fill(a[0]), ...a, ...Array<number>(k).fill(a[a.length - 1])];
  const c = [0];
  for (const x of pad) c.push(c[c.length - 1] + x);
  return a.map((_, i) => (c[i + n] - c[i]) / n);
}

/** numpy.unwrap for radians: remove jumps of more than half a turn between neighbours. */
export function unwrapRad(a: number[]): number[] {
  const twoPi = 2 * Math.PI;
  const out = [a[0]];
  let correction = 0;
  for (let i = 1; i < a.length; i++) {
    const dd = a[i] - a[i - 1];
    let ddmod = ((((dd + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
    if (ddmod === -Math.PI && dd > 0) ddmod = Math.PI;
    if (Math.abs(dd) >= Math.PI) correction += ddmod - dd;
    out.push(a[i] + correction);
  }
  return out;
}

/** Python's round(): halves go to the even neighbour. */
function roundHalfEven(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** Fill frames with no pose by straight lines between their neighbours; the ends repeat (rulings, spec 3). */
export function fillGaps<T extends number[]>(series: (T | null)[]): T[] {
  const known = series.flatMap((p, i) => (p ? [i] : []));
  if (known.length === 0) throw new MeasureError(WHOLE_BODY);
  return series.map((p, i) => {
    if (p) return p;
    const after = known.find((k) => k > i);
    const before = [...known].reverse().find((k) => k < i);
    if (before === undefined) return series[after!]!;
    if (after === undefined) return series[before]!;
    const f = (i - before) / (after - before);
    const a = series[before]!;
    const b = series[after]!;
    return a.map((v, j) => v + (b[j] - v) * f) as T;
  });
}

const smooth = (pts: Pt[], n: number): Pt[] => {
  const xs = centredMean(pts.map((p) => p[0]), n);
  const ys = centredMean(pts.map((p) => p[1]), n);
  return xs.map((x, i) => [x, ys[i]]);
};
const mid = (a: Pt[], b: Pt[]): Pt[] => a.map((p, i) => [(p[0] + b[i][0]) / 2, (p[1] + b[i][1]) / 2]);
const norm = (x: number, y: number) => Math.hypot(x, y);
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
/** First index of the smallest value (numpy argmin). */
const argMin = (idx: number[], f: (i: number) => number) => idx.reduce((best, i) => (f(i) < f(best) ? i : best), idx[0]);
const argMax = (idx: number[], f: (i: number) => number) => idx.reduce((best, i) => (f(i) > f(best) ? i : best), idx[0]);
/** First index from `from` where the test holds; `from` itself when none does (numpy argmax of all-false). */
const firstFrom = (from: number, n: number, test: (i: number) => boolean) => {
  for (let i = from; i < n; i++) if (test(i)) return i;
  return from;
};

export const SLOW_MOTION =
  'This looks like a slow-motion clip. Deep analysis needs normal speed. Film at normal speed and try again.';
export const NO_SWING = 'We couldn’t find a swing in this clip.';

/** The levelled series, address and takeaway that every later step starts from (spec 3–5.4). */
function prepare(t: SwingTrack) {
  const { fps, frameWidth: W, frameHeight: H } = t;
  const start = t.startFrame ?? 0;
  const N = t.cameraRollRad.length;
  const series = (name: Joint2D): Pt[] => {
    const s = t.landmarks[name];
    if (!s) throw new Error(`Missing landmark series: ${name}`);
    return smooth(fillGaps(s), 3); // spec 3: centred 3-frame mean
  };

  // spec 4: level the picture: remove the camera shake, then rotate out the phone tilt about the centre.
  const level = (pts: Pt[]): Pt[] =>
    pts.map((p, i) => {
      const x = p[0] - t.cameraShiftPx[i][0] - W / 2;
      const y = p[1] - t.cameraShiftPx[i][1] - H / 2;
      const c = Math.cos(t.cameraRollRad[i]);
      const s = Math.sin(t.cameraRollRad[i]);
      return [x * c + y * s, -x * s + y * c];
    });
  const L = (name: Joint2D) => level(series(name));
  const hands = mid(L('left_wrist'), L('right_wrist'));
  const shoulders = mid(L('left_shoulder'), L('right_shoulder'));
  const hips = mid(L('left_hip'), L('right_hip'));
  const head = mid(L('left_ear'), L('right_ear'));

  // spec 5.2: scale.
  const pxPerCm = t.heightPxAtAddress / t.heightCm;

  // spec 2 and 5.3: the hands go above the shoulder line (+50 px at 1920 px tall).
  const isUp = (i: number) => hands[i][1] < shoulders[i][1] + (50 * H) / 1920;
  const iUp = range(0, N).find(isUp);
  if (iUp === undefined) throw new MeasureError(NO_SWING);
  // spec 5.3: address = the 0.5 s before the hands start moving; 9-frame mean speed, as jitter is 0.3–0.7 cm/frame.
  const speed = [0, ...range(1, N).map((i) => norm(hands[i][0] - hands[i - 1][0], hands[i][1] - hands[i - 1][1]) / pxPerCm)];
  const speed9 = centredMean(speed, 9);
  let i = iUp;
  while (i > 15 && speed9[i - 1] > 0.5) i--;
  const A = range(i - 15, i);
  const aHands: Pt = [mean(A.map((k) => hands[k][0])), mean(A.map((k) => hands[k][1]))];
  const disp = hands.map((p) => norm(p[0] - aHands[0], p[1] - aHands[1]) / pxPerCm);
  // spec 5.4: takeaway = first frame 5 cm clear of address, walked back while still above 1.3 cm and falling.
  let iTa = firstFrom(i, N, (k) => disp[k] > 5.0);
  while (iTa > i && disp[iTa - 1] < disp[iTa] && disp[iTa - 1] > 1.3) iTa--;

  const clipS = (k: number) => (start + k) / fps;
  return { fps, start, N, L, hands, shoulders, hips, head, pxPerCm, isUp, iUp, A, disp, iTa, clipS };
}

/**
 * Impact from the body alone (ruling: the spec covers the ball and the sound only). Through impact
 * the hands drop below the shoulder line between the top and the finish; impact is where, in that
 * stretch, they pass closest to their address position. A dip shorter than 0.1 s at the top is
 * tracking noise, not the downswing.
 */
function poseImpactIndex(p: ReturnType<typeof prepare>): number {
  const minFrames = Math.max(3, Math.round(0.1 * p.fps));
  let k = p.iUp;
  while (k < p.N) {
    while (k < p.N && p.isUp(k)) k++;
    const down = k;
    while (k < p.N && !p.isUp(k)) k++;
    if (k - down >= minFrames) return argMin(range(down, k), (j) => p.disp[j]);
  }
  throw new MeasureError(NO_SWING);
}

/** The body's impact time in clip seconds: the centre of the ±0.3 s search for the strike sound when the ball wasn't found. */
export function poseImpactTime(t: SwingTrack): number {
  const p = prepare(t);
  return p.clipS(poseImpactIndex(p));
}

/** spec 5.3: the address window's clip frames, judged with the track's current scale. */
export function addressFrames(t: SwingTrack): number[] {
  const p = prepare(t);
  return p.A.map((k) => p.start + k);
}

/** Measure one swing (spec 5–6). Throws MeasureError for a clip it can't measure. */
export function measureSwing(t: SwingTrack): SwingMeasures {
  const p = prepare(t);
  const { fps, start, N, L, hands, shoulders, hips, head, pxPerCm, A, iTa, clipS } = p;

  // spec 5.5 and "Errors": impact comes from the ball when it was followed off the mat (the
  // midpoint of its last frame on the mat and the first frame it's gone for good); failing that,
  // from the strike sound alone; failing that, from the body. Only the ball gives normal confidence,
  // and only when any sound agrees within 0.1 s.
  let tImp: number;
  let iImp: number;
  let impactSource: ImpactSource;
  let audioGap: number | null = null;
  if (t.ballLastOnMatTime != null && t.ballFirstGoneTime != null) {
    impactSource = 'ball';
    tImp = (t.ballLastOnMatTime + t.ballFirstGoneTime) / 2;
    iImp = roundHalfEven(t.ballLastOnMatTime * fps) - start; // last frame with the ball on the mat
    audioGap = t.audioPeakTime == null ? null : Math.abs(t.audioPeakTime - tImp);
  } else if (t.audioPeakTime != null) {
    impactSource = 'audio';
    tImp = t.audioPeakTime;
    iImp = Math.floor(t.audioPeakTime * fps + 1e-9) - start; // the frame the strike happens in
  } else {
    impactSource = 'pose';
    iImp = poseImpactIndex(p);
    tImp = clipS(iImp);
  }
  const impactConfidence: Confidence = impactSource === 'ball' && (audioGap === null || audioGap <= 0.1) ? 'normal' : 'low';
  if (iImp <= iTa || iImp >= N) throw new MeasureError(NO_SWING);
  // spec 5.5: a real-time swing takes about 3 s from takeaway to impact; slow motion stretches it.
  if (tImp - clipS(iTa) > 5) throw new SlowMotionError(SLOW_MOTION);

  // spec 5.6–5.8: top = hands highest; downswing start = hands 2.5 cm below the top, walked back; finish.
  const iTop = argMin(range(iTa, iImp), (k) => hands[k][1]);
  const topY = hands[iTop][1];
  const drop = hands.map((p) => (p[1] - topY) / pxPerCm);
  let iDs = firstFrom(iTop, N, (k) => drop[k] > 2.5);
  while (iDs > iTop && hands[iDs - 1][1] < hands[iDs][1] && drop[iDs - 1] > 0.6) iDs--;
  const after = range(iImp + 1, Math.min(N, Math.ceil(iImp + 1 + 2 * fps)));
  const iFin = after.length ? argMin(after, (k) => hands[k][1]) : iImp;

  // spec 6: angles from levelled points.
  const spine = (k: number) => {
    const vx = shoulders[k][0] - hips[k][0];
    const vy = shoulders[k][1] - hips[k][1];
    return Math.atan2(Math.abs(vx), -vy) * DEG;
  };
  const side = sides(t.handedness);
  const kneePts = { lead: kneeSeries(side.leadSide), trail: kneeSeries(side.trailSide) };
  function kneeSeries(s: 'left' | 'right') {
    return { hip: L(`${s}_hip`), knee: L(`${s}_knee`), ankle: L(`${s}_ankle`) };
  }
  const knee = (which: 'lead' | 'trail', k: number) => {
    const { hip, knee: kn, ankle } = kneePts[which];
    const a: Pt = [hip[k][0] - kn[k][0], hip[k][1] - kn[k][1]];
    const b: Pt = [ankle[k][0] - kn[k][0], ankle[k][1] - kn[k][1]];
    const cos = (a[0] * b[0] + a[1] * b[1]) / norm(a[0], a[1]) / norm(b[0], b[1]);
    return 180 - Math.acos(Math.min(1, Math.max(-1, cos))) * DEG;
  };
  const at = (f: (k: number) => number) => ({ address: mean(A.map(f)), top: f(iTop), impact: f(iImp) });
  const spineDeg = at(spine);
  const leadKneeDeg = at((k) => knee('lead', k));
  const trailKneeDeg = at((k) => knee('trail', k));

  // spec 6: head = ear midpoint, distance from its address position, takeaway to impact.
  const aHead: Pt = [mean(A.map((k) => head[k][0])), mean(A.map((k) => head[k][1]))];
  const headCm = (k: number) => norm(head[k][0] - aHead[0], head[k][1] - aHead[1]) / pxPerCm;
  const kMax = argMax(range(iTa, iImp + 1), headCm);

  // spec 6: hip turn from world landmarks: yaw of the hip line, unwrapped, 5-frame mean, relative to address.
  const lh = fillGaps(t.world.left_hip);
  const rh = fillGaps(t.world.right_hip);
  const yawRaw = unwrapRad(rh.map((r, k) => Math.atan2(r[2] - lh[k][2], r[0] - lh[k][0]))).map((x) => x * DEG);
  const yaw = centredMean(yawRaw, 5);
  const aYaw = mean(A.map((k) => yaw[k]));
  const yawRel = yaw.map((y) => y - aYaw);
  const dir = yawRel[iTop] >= 0 ? 1 : -1; // the backswing direction defines "back"
  const hipTurnBackDeg = Math.max(...range(iTa, iTop + 1).map((k) => dir * yawRel[k]));
  const hipsOpenAtImpactDeg = -dir * yawRel[iImp];

  // spec 11: the same numbers on every frame, for the coach player's live panel.
  // Rounded to 0.1 to keep the saved analysis small; −0 becomes 0, as it would in a backup file.
  const r1 = (x: number) => Math.round(x * 10) / 10 + 0;
  const every = range(0, N);
  const live: LiveSeries = {
    spineDeg: every.map((k) => r1(spine(k))),
    leadKneeDeg: every.map((k) => r1(knee('lead', k))),
    trailKneeDeg: every.map((k) => r1(knee('trail', k))),
    headCm: every.map((k) => r1(headCm(k))),
    hipTurnDeg: every.map((k) => r1(dir * yawRel[k])),
  };

  const backswingS = (iTop - iTa) / fps;
  const downswingS = tImp - clipS(iDs);
  return {
    pxPerCm,
    times: {
      takeaway: clipS(iTa),
      top: clipS(iTop),
      downswingStart: clipS(iDs),
      impact: tImp,
      finish: clipS(iFin),
      addressWindow: [clipS(A[0]), clipS(A[A.length - 1])],
      audioImpactGap: audioGap,
    },
    frames: { takeaway: start + iTa, top: start + iTop, downswingStart: start + iDs, impact: start + iImp, finish: start + iFin },
    impactSource,
    impactConfidence,
    backswingS,
    pauseS: (iDs - iTop) / fps,
    downswingS,
    tempo: backswingS / downswingS,
    spineDeg,
    leadKneeDeg,
    trailKneeDeg,
    headMaxCm: headCm(kMax),
    headMaxTime: clipS(kMax),
    headAtImpactCm: headCm(iImp),
    hipTurnBackDeg,
    hipsOpenAtImpactDeg,
    trailKneeStraightenDeg: trailKneeDeg.address - trailKneeDeg.top,
    spineLossDeg: spineDeg.address - spineDeg.impact,
    live,
  };
}

/** One coarse-pass frame (spec 2): raw hand and shoulder midpoints, or null where no pose was found. */
export interface CoarseSample {
  frame: number;
  hands: Pt | null;
  shoulders: Pt | null;
}

export interface SwingWindow {
  /** First and last coarse frame with the hands up. */
  firstUpFrame: number;
  lastUpFrame: number;
  /** The frames the fine pass tracks, inclusive. */
  startFrame: number;
  endFrame: number;
}

/**
 * spec 2: each block of "hands up" frames in the coarse pass is one swing, tracked from 2.5 s
 * before its first up frame to 2.0 s after its last. Hands are up above the shoulder line + 50 px
 * (at 1920 px tall).
 *
 * Rulings (the spec doesn't cover these):
 * - One swing makes two blocks: the hands are up at the top, drop below the line through impact,
 *   and are up again in the finish (0.8 s apart in the golden clip). Blocks less than 1.5 s apart
 *   are one swing; two real swings are always further apart, because the golfer has to set up again.
 * - A swing with fewer than 3 up samples is a tracking glitch.
 * - One sample with no pose inside a block doesn't split it.
 */
const SAME_SWING_GAP_S = 1.5;

export function findSwingWindows(samples: CoarseSample[], fps: number, frameHeight: number, frameCount: number): SwingWindow[] {
  const margin = (50 * frameHeight) / 1920;
  const blocks: { first: number; last: number; count: number }[] = [];
  let block: { first: number; last: number; count: number } | null = null;
  let missing = 0;
  const close = () => {
    if (block) blocks.push(block);
    block = null;
    missing = 0;
  };
  for (const s of samples) {
    if (!s.hands || !s.shoulders) {
      if (block && ++missing > 1) close();
      continue;
    }
    if (s.hands[1] < s.shoulders[1] + margin) {
      if (block) {
        block.last = s.frame;
        block.count++;
      } else block = { first: s.frame, last: s.frame, count: 1 };
      missing = 0;
    } else close();
  }
  close();

  const swings: { first: number; last: number; count: number }[] = [];
  for (const b of blocks) {
    const prev = swings.at(-1);
    if (prev && (b.first - prev.last) / fps < SAME_SWING_GAP_S) {
      prev.last = b.last;
      prev.count += b.count;
    } else swings.push({ ...b });
  }
  return swings
    .filter((b) => b.count >= 3)
    .map((b) => ({
      firstUpFrame: b.first,
      lastUpFrame: b.last,
      startFrame: Math.max(0, b.first - Math.round(2.5 * fps)),
      endFrame: Math.min(frameCount - 1, b.last + Math.round(2.0 * fps)),
    }));
}

/** Every frame the fine pass must track, once, in order (spec 3). */
export function fineFrames(windows: SwingWindow[]): number[] {
  const frames = new Set<number>();
  for (const w of windows) for (let f = w.startFrame; f <= w.endFrame; f++) frames.add(f);
  return [...frames].sort((a, b) => a - b);
}

/** spec "Errors": no pose in more than 20% of a swing's frames means the body wasn't in the picture. */
export function tooManyMissing(series: unknown[]): boolean {
  return series.filter((p) => p === null).length > 0.2 * series.length;
}

/** spec 5.1b: MediaPipe's thigh and shin lengths as shares of standing height, measured on an upright golfer. */
const THIGH_SHARE = 0.191;
const SHIN_SHARE = 0.2;

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const midpoint = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/**
 * spec 5.1b: height in pixels from the legs: each thigh ÷ 0.191 and each shin ÷ 0.200, averaged over
 * both legs and the given clip frames. On the golden swing this gives 1127 px, against 1132 px from
 * the upright method.
 */
export function legsHeightPx(landmarks: SwingTrack['landmarks'], frames: number[], startFrame = 0): number {
  const thighs: number[] = [];
  const shins: number[] = [];
  for (const f of frames) {
    const i = f - startFrame;
    for (const s of ['left', 'right'] as const) {
      const hip = landmarks[`${s}_hip`]?.[i];
      const knee = landmarks[`${s}_knee`]?.[i];
      const ankle = landmarks[`${s}_ankle`]?.[i];
      if (hip && knee) thighs.push(dist(hip, knee));
      if (knee && ankle) shins.push(dist(knee, ankle));
    }
  }
  if (thighs.length === 0 || shins.length === 0) throw new MeasureError(WHOLE_BODY);
  return (mean(thighs) / THIGH_SHARE + mean(shins) / SHIN_SHARE) / 2;
}

/**
 * spec 5.1a: carry the upright height back to the address depth. The ratio of how far the feet sit
 * below the grass line at address and when upright is the ratio of the two distances from the phone.
 */
export function uprightHeightAtAddress(
  heightUpPx: number,
  address: { feetY: number; horizonY: number },
  upright: { feetY: number; horizonY: number },
): number {
  return (heightUpPx * (address.feetY - address.horizonY)) / (upright.feetY - upright.horizonY);
}

/** spec 5.1: the upright height when there is one; if the legs differ from it by more than 8%, the mean of the two, marked low. */
export function combineScale(uprightPx: number | null, legsPx: number): { heightPx: number; confidence: Confidence; method: 'upright' | 'legs' | 'both' } {
  if (uprightPx === null) return { heightPx: legsPx, confidence: 'normal', method: 'legs' };
  if (Math.abs(uprightPx - legsPx) / uprightPx > 0.08) return { heightPx: (uprightPx + legsPx) / 2, confidence: 'low', method: 'both' };
  return { heightPx: uprightPx, confidence: 'normal', method: 'upright' };
}

/** 180° − the hip–knee–ankle angle: 0 for a straight leg. */
function bendDeg(hip: Pt, knee: Pt, ankle: Pt): number {
  const a: Pt = [hip[0] - knee[0], hip[1] - knee[1]];
  const b: Pt = [ankle[0] - knee[0], ankle[1] - knee[1]];
  const cos = (a[0] * b[0] + a[1] * b[1]) / norm(a[0], a[1]) / norm(b[0], b[1]);
  return 180 - Math.acos(Math.min(1, Math.max(-1, cos))) * DEG;
}

/**
 * spec 5.1a: a frame after the finish where the golfer stands straight and still: both knees within
 * 15° of straight, still for 0.5 s (hips and head within 15 px, at 1920 px tall, of where they
 * started). Ruling: the hands must also be below the shoulders. At the finish the knees are already
 * straight and the hands are up by the head, where they would spoil the top of the mask. Returns the
 * series index in the middle of the first such half-second, or null.
 */
export function findUprightFrame(landmarks: SwingTrack['landmarks'], fromIndex: number, fps: number, frameHeight: number): number | null {
  const at = (j: Joint2D, i: number) => landmarks[j]?.[i] ?? null;
  const pair = (a: Joint2D, b: Joint2D, i: number) => {
    const p = at(a, i);
    const q = at(b, i);
    return p && q ? midpoint(p, q) : null;
  };
  const upright = (i: number) => {
    for (const s of ['left', 'right'] as const) {
      const hip = at(`${s}_hip`, i);
      const knee = at(`${s}_knee`, i);
      const ankle = at(`${s}_ankle`, i);
      if (!hip || !knee || !ankle || bendDeg(hip, knee, ankle) > 15) return false;
    }
    const hands = pair('left_wrist', 'right_wrist', i);
    const shoulders = pair('left_shoulder', 'right_shoulder', i);
    return !!hands && !!shoulders && hands[1] > shoulders[1];
  };
  const run = Math.round(0.5 * fps);
  const tol = (15 * frameHeight) / 1920;
  const length = landmarks.left_hip?.length ?? 0;
  for (let first = Math.max(0, fromIndex); first + run <= length; first++) {
    const hips0 = pair('left_hip', 'right_hip', first);
    const head0 = pair('left_ear', 'right_ear', first);
    if (!hips0 || !head0) continue;
    let still = true;
    for (let i = first; i < first + run && still; i++) {
      const hips = pair('left_hip', 'right_hip', i);
      const head = pair('left_ear', 'right_ear', i);
      still = upright(i) && !!hips && !!head && dist(hips, hips0) <= tol && dist(head, head0) <= tol;
    }
    if (still) return first + Math.floor(run / 2);
  }
  return null;
}

/** The number each check judges (spec 7), from the measures. */
export function checkValues(m: MeasureValues): CheckValues {
  return {
    setupBend: m.spineDeg.address,
    headSteady: m.headMaxCm,
    trailKneeLoads: m.trailKneeStraightenDeg,
    backswingTime: m.backswingS,
    downswingTime: m.downswingS,
    tempo: m.tempo,
    postureHeld: m.spineLossDeg,
    hipTurnBack: m.hipTurnBackDeg,
    hipsOpenAtImpact: m.hipsOpenAtImpactDeg,
  };
}

/** Measure a swing, judge the nine checks and score it (spec 5–7). */
export function analyseSwing(t: SwingTrack): SwingResult {
  const m = measureSwing(t);
  const checks = judgeChecks(checkValues(m));
  return { ...m, checks, score: countPassed(checks) };
}
