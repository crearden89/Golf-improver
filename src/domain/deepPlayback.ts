/**
 * The coach player's rules (spec 11), apart from any drawing: what phase the swing is in at a clip
 * time, the live numbers, when each check gets its tick or cross, the result card at the finish,
 * and what of the ball and club to show. Timings the spec leaves open follow the session's coach
 * video (docs/deep-analysis/reference-python/render.py).
 */
import type { CheckKey } from '../ai/deepAnalysis/prompts';
import { BENCHMARKS, benchmarkFor } from './deepBenchmarks';
import { formatValue, type CheckResults, type CheckValues } from './deepChecks';
import type { Pt } from './deepMetrics';
import { sides } from './handedness';
import type { DeepSwing, Handedness } from './types';

type Times = DeepSwing['times'];

export type Phase = 'Address' | 'Backswing' | 'Top' | 'Downswing' | 'Impact' | 'Follow-through' | 'Finish' | 'Done';

/** As the session's coach video: "Impact" for 0.3 s, the result card for 1 s easing over 0.12 s, the burst for 0.4 s. */
const IMPACT_PILL_S = 0.3;
export const RESULT_CARD_S = 1;
const CARD_EASE_S = 0.12;
const BURST_S = 0.4;
/** spec 11: the path fades out over 0.6 s about 2 s after the finish. */
const PATH_HOLD_S = 2;
const PATH_FADE_S = 0.6;

/** Seconds from one moment to another, to the microsecond, so 16.233 − 15.233 is exactly 1. */
const since = (t: number, from: number) => Math.round((t - from) * 1e6) / 1e6;

/** spec 11: the phase pill. */
export function phaseAt(t: number, times: Times): Phase {
  if (t < times.takeaway) return 'Address';
  if (t < times.top) return 'Backswing';
  if (t < times.downswingStart) return 'Top';
  if (t < times.impact) return 'Downswing';
  if (since(t, times.impact) < IMPACT_PILL_S) return 'Impact';
  if (t < times.finish) return 'Follow-through';
  if (since(t, times.finish) < RESULT_CARD_S) return 'Finish';
  return 'Done';
}

/** spec 11: the analysed frame nearest the video's time. Frame f is shown from f ÷ fps. */
export function nearestFrame(timeS: number, fps: number): number {
  return Math.round(timeS * fps);
}

const MOMENTS = ['takeaway', 'top', 'downswingStart', 'impact', 'finish'] as const;

/**
 * The time on screen as the analysis counts it: on a key frame, that moment's own time. A file's frame can
 * start a hair before the moment saved for it, and impact is often timed between two frames, so the plain
 * time would name the part of the swing before the one on screen.
 */
export function momentTime(swing: Pick<DeepSwing, 'keyFrames' | 'times'>, timeS: number, fps: number): number {
  const frame = nearestFrame(timeS, fps);
  const moment = MOMENTS.find((m) => swing.keyFrames[m] === frame);
  return moment ? swing.times[moment] : timeS;
}

export interface LiveNumbers {
  spineDeg: number | null;
  leadKneeDeg: number | null;
  trailKneeDeg: number | null;
  headCm: number | null;
  hipTurnDeg: number | null;
  backswingS: number | null;
  downswingS: number | null;
  tempo: number | null;
}

const NOTHING: LiveNumbers = { spineDeg: null, leadKneeDeg: null, trailKneeDeg: null, headCm: null, hipTurnDeg: null, backswingS: null, downswingS: null, tempo: null };

/**
 * spec 11: the live numbers at clip time t. The angles follow the swing to the finish and then hold;
 * the head and hips count from takeaway and hold at impact (after it, the club and the follow-through
 * move them for reasons that aren't faults). The backswing timer counts up and stops at the top, the
 * downswing timer stops at impact, and the rhythm shows once both are known.
 */
export function liveAt(swing: Pick<DeepSwing, 'window' | 'keyFrames' | 'times' | 'metrics' | 'live'>, timeS: number, fps: number): LiveNumbers {
  const { window: w, keyFrames: k, times, live } = swing;
  const f = nearestFrame(timeS, fps);
  const t = momentTime(swing, timeS, fps);
  if (f < w.startFrame) return NOTHING;
  const at = (series: number[], frame: number): number | null => series[frame - w.startFrame] ?? null;
  const angles = Math.min(f, k.finish);
  const moving = t >= times.takeaway;
  const body = Math.min(Math.max(f, k.takeaway), k.impact);
  return {
    spineDeg: at(live.spineDeg, angles),
    leadKneeDeg: at(live.leadKneeDeg, angles),
    trailKneeDeg: at(live.trailKneeDeg, angles),
    headCm: moving ? at(live.headCm, body) : null,
    hipTurnDeg: moving ? at(live.hipTurnDeg, body) : null,
    backswingS: moving ? Math.min(t, times.top) - times.takeaway : null,
    downswingS: t >= times.downswingStart ? Math.min(t, times.impact) - times.downswingStart : null,
    tempo: t >= times.impact ? swing.metrics.tempo : null,
  };
}

export interface LiveRow {
  label: string;
  value: string;
  rough?: boolean;
}

/** spec 11: the live numbers in words, with the knees named lead and trail and the side for this golfer. */
export function liveRows(n: LiveNumbers, h: Handedness): LiveRow[] {
  const { leadSide, trailSide } = sides(h);
  const show = (x: number | null, text: (v: number) => string) => (x === null ? '—' : text(x));
  const deg = (v: number) => `${Math.round(v)}°`;
  const hips = (v: number) => {
    const whole = Math.round(Math.abs(v));
    return whole === 0 ? '0°' : `${whole}° ${v > 0 ? 'back' : 'open'}`;
  };
  return [
    { label: 'Bend over', value: show(n.spineDeg, deg) },
    { label: `Lead knee bend (${leadSide})`, value: show(n.leadKneeDeg, deg) },
    { label: `Trail knee bend (${trailSide})`, value: show(n.trailKneeDeg, deg) },
    { label: 'Head movement', value: show(n.headCm, (v) => `${v.toFixed(1)} cm`) },
    { label: 'Hip turn', value: show(n.hipTurnDeg, hips), rough: true },
    { label: 'Swing back', value: show(n.backswingS, (v) => `${v.toFixed(2)} s`) },
    { label: 'Swing down', value: show(n.downswingS, (v) => `${v.toFixed(2)} s`) },
    { label: 'Rhythm', value: show(n.tempo, (v) => `${v.toFixed(1)} to 1`) },
  ];
}

/** spec 11: when each check can be judged — the set-up at takeaway; backswing time, trail knee and hip turn at the top; the rest at impact. */
const STAGE: Record<CheckKey, 'takeaway' | 'top' | 'impact'> = {
  setupBend: 'takeaway',
  backswingTime: 'top',
  trailKneeLoads: 'top',
  hipTurnBack: 'top',
  headSteady: 'impact',
  downswingTime: 'impact',
  tempo: 'impact',
  postureHeld: 'impact',
  hipsOpenAtImpact: 'impact',
};

export function checkJudgedAt(key: CheckKey, times: Times): number {
  return times[STAGE[key]];
}

/** The checks in the order they get judged, in the table's order within each moment, so ticks appear top down. */
export function checksInRevealOrder(): CheckKey[] {
  const rank = { takeaway: 0, top: 1, impact: 2 } as const;
  return BENCHMARKS.map((b) => b.key).sort((a, b) => rank[STAGE[a]] - rank[STAGE[b]]);
}

export interface CheckRow {
  key: CheckKey;
  label: string;
  /** Hip turn from a phone video is always rough (spec 6). */
  rough: boolean;
  /** Null until the check can be judged. */
  passed: boolean | null;
  detail: string;
}

/**
 * spec 11: the checks panel at clip time t. Each check waits until its moment, then shows its
 * result with your number against the pros, in the table's words.
 */
export function checkRowsAt(values: CheckValues, checks: CheckResults, times: Times, t: number): { rows: CheckRow[]; judged: number; good: number } {
  const rows = checksInRevealOrder().map((key): CheckRow => {
    const b = benchmarkFor(key);
    const judged = t >= checkJudgedAt(key, times);
    return {
      key,
      label: b.label,
      rough: b.confidence === 'low',
      passed: judged ? checks[key] : null,
      detail: judged ? `${formatValue(key, values[key])} · pros ${b.pro}` : 'waiting…',
    };
  });
  const judged = rows.filter((r) => r.passed !== null);
  return { rows, judged: judged.length, good: judged.filter((r) => r.passed).length };
}

/** spec 11: the result card shows for 1 s from the finish, easing in and out. */
export function flashOpacity(t: number, times: Times): number {
  const k = since(t, times.finish);
  if (k < 0 || k >= RESULT_CARD_S) return 0;
  return Math.min(1, k / CARD_EASE_S, (RESULT_CARD_S - k) / CARD_EASE_S);
}

/** spec 11: the result card's lines. */
export function resultCard(swingNumber: number, score: number, tempo: number, impactS: number): string[] {
  return [`Swing ${swingNumber}`, `${score} of 9 checks`, `Rhythm ${tempo.toFixed(1)} to 1 · pro 3 to 1`, `Impact at ${impactS.toFixed(2)} s`];
}

/** spec 11: the club path and the launch line stay until about 2 s after the finish, then fade over 0.6 s. */
export function pathOpacity(t: number, times: Times): number {
  const k = since(t, times.finish) - PATH_HOLD_S;
  return k <= 0 ? 1 : Math.max(0, 1 - k / PATH_FADE_S);
}

export interface BallView {
  /** Where to ring the ball on the mat, until impact. */
  ring: Pt | null;
  /** The white burst ring at the ball, 0 to 1 through its 0.4 s. */
  burst: { pos: Pt; progress: number } | null;
  /** The launch line so far: the ball at impact, then each point found in the air. */
  launch: Pt[];
}

/** spec 11: a red ring on the ball until impact, a white burst ring at impact, then the launch line (spec 7: when the ball was seen in the air 2 or more times). */
export function ballAt(swing: Pick<DeepSwing, 'window' | 'keyFrames' | 'times' | 'ball' | 'ballFlight'>, t: number, fps: number): BallView {
  const f = nearestFrame(t, fps);
  const start = swing.window.startFrame;
  const onMat = swing.ball.track[swing.keyFrames.impact - start] ?? swing.ball.address;
  const sinceImpact = since(t, swing.times.impact);
  const flown = swing.ballFlight.filter((b) => b.frame <= f).map((b) => b.pos);
  return {
    ring: sinceImpact < 0 ? (swing.ball.track[f - start] ?? null) : null,
    burst: onMat && sinceImpact >= 0 && sinceImpact < BURST_S ? { pos: onMat, progress: sinceImpact / BURST_S } : null,
    // spec 7: a flight seen only once is too little to draw.
    launch: onMat && swing.ballFlight.length >= 2 && flown.length ? [onMat, ...flown] : [],
  };
}

/**
 * spec 11: the clubhead's path from takeaway to this frame, one line per stretch the club was seen
 * (spec 8: never a curve across a gap), and the clubhead now, up to the finish.
 */
export function clubAt(swing: Pick<DeepSwing, 'keyFrames' | 'clubPath'>, frame: number): { lines: Pt[][]; head: Pt | null } {
  if (!swing.clubPath) return { lines: [], head: null };
  const lines: Pt[][] = [];
  let head: Pt | null = null;
  for (const s of swing.clubPath.segments) {
    const last = s.startFrame + s.points.length - 1;
    const from = Math.max(swing.keyFrames.takeaway, s.startFrame);
    const to = Math.min(frame, last);
    if (to >= from) lines.push(s.points.slice(from - s.startFrame, to - s.startFrame + 1));
    if (frame >= s.startFrame && frame <= last && frame <= swing.keyFrames.finish) head = s.points[frame - s.startFrame];
  }
  return { lines, head };
}
