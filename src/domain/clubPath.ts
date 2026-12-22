/**
 * spec 8: the clubhead path. Which frames Claude is shown (8.1), and how its marks become the path
 * the coach player draws (8.4). Pure maths: no React or browser APIs.
 */
import type { Pt } from './deepMetrics';
import type { ClubMark, ClubPath } from './types';

/**
 * spec 8.1: at most this many frames go to Claude, in one request. The spec said 34; the upgrade
 * design of 22/12/2026 raised it, because a slow swing cut to 26 frames drew a line that was 14 px
 * out even when every mark on it was perfect.
 */
export const MAX_LOCATOR_FRAMES = 48;
/** spec 8.4: never draw a curve across a longer stretch with no mark; start a new segment instead. */
export const MAX_GAP_S = 0.35;
/** spec 8.4: the slack on a mark's jump, in pixels for a 1920 px frame. */
const SLACK_PX_1920 = 40;
const EPS = 1e-6;

export interface KeyTimes {
  takeaway: number;
  top: number;
  downswingStart: number;
  impact: number;
  finish: number;
}

/**
 * spec 8.1: the paces to try, the spec's own first. Each step thins the slow parts first: going back
 * and through (every 0.2 s, then 0.3 s), then the top; the fast part near impact is thinned last.
 * Never thinner than every 0.3 s, so the sampling alone never leaves a stretch longer than the
 * 0.35 s the path may cross (8.4).
 */
const PACES = [
  { slowS: 0.2, midS: 0.1 },
  { slowS: 0.3, midS: 0.1 },
  { slowS: 0.3, midS: 0.2 },
  { slowS: 0.3, midS: 0.3 },
] as const;
const THINNEST_S = 0.3;

/** spec 8.1: the clip frames to show Claude for one swing, in order, inside its window. */
export function pickLocatorFrames(times: KeyTimes, fps: number, window: { startFrame: number; endFrame: number }): number[] {
  const at = (s: number) => s * fps; // clip seconds to (fractional) frames
  const top = at(times.top);
  const ds = at(times.downswingStart);
  const impact = at(times.impact);
  const fastStart = ds + 0.6 * (impact - ds); // 60% of the way through the downswing
  const fastEnd = Math.floor(impact + at(0.2) + EPS);
  const steps = (from: number, to: number, step: number) => {
    const out: number[] = [];
    for (let k = 0; from + k * step <= to + EPS; k++) out.push(Math.round(from + k * step));
    return out;
  };
  const pick = (slowS: number, midS: number, fastEvery: number) => {
    const frames = [
      ...steps(at(times.takeaway) - at(0.3), top, at(slowS)),
      // Ruling (Task 7): the spec's 0.1 s pace runs from the top to the downswing start + 0.1 s, and
      // every frame from 60% of the way down. On a slow downswing that leaves a hole (0.57 s on
      // the golden clip), so the top's pace carries on until the fast part starts, as the session's own
      // marks did (every 0.1 s from 13.0 to 13.4 s).
      ...steps(top, Math.max(ds + at(0.1), fastStart), at(midS)),
      ...steps(Math.ceil(fastStart - EPS), fastEnd, fastEvery),
      ...steps(fastEnd, at(times.finish) + at(0.3), at(slowS)),
    ];
    return [...new Set(frames)].filter((f) => f >= window.startFrame && f <= window.endFrame).sort((a, b) => a - b);
  };

  for (const p of PACES) {
    const frames = pick(p.slowS, p.midS, 1);
    if (frames.length <= MAX_LOCATOR_FRAMES) return frames;
  }
  const last = PACES[PACES.length - 1];
  const thinnest = Math.max(1, Math.floor(THINNEST_S * fps + EPS));
  for (let every = 2; every <= thinnest; every++) {
    const frames = pick(last.slowS, last.midS, every);
    if (frames.length <= MAX_LOCATOR_FRAMES) return frames;
  }
  // A swing too long for the limit even at the thinnest pace: spread them evenly, first and last kept.
  const all = pick(last.slowS, last.midS, thinnest);
  return Array.from({ length: MAX_LOCATOR_FRAMES }, (_, k) => all[Math.round((k * (all.length - 1)) / (MAX_LOCATOR_FRAMES - 1))]);
}

/**
 * Monotone cubic interpolation (PCHIP, Fritsch–Carlson, as scipy's PchipInterpolator): passes
 * through every point and never overshoots between two of them, so the drawn club path never bulges
 * past where Claude saw the club (spec 8.4). xs must be strictly increasing.
 */
export function pchip(xs: number[], ys: number[], at: number[]): number[] {
  const n = xs.length;
  if (n === 1) return at.map(() => ys[0]);
  const h = xs.slice(1).map((x, k) => x - xs[k]);
  const m = h.map((hk, k) => (ys[k + 1] - ys[k]) / hk);
  const d = new Array<number>(n);
  if (n === 2) {
    d[0] = d[1] = m[0];
  } else {
    for (let k = 1; k < n - 1; k++) {
      // A flat stretch or a turn (slopes of different signs) gets a flat tangent: no overshoot.
      if (m[k - 1] * m[k] <= 0) d[k] = 0;
      else {
        const w1 = 2 * h[k] + h[k - 1];
        const w2 = h[k] + 2 * h[k - 1];
        d[k] = (w1 + w2) / (w1 / m[k - 1] + w2 / m[k]);
      }
    }
    d[0] = endSlope(h[0], h[1], m[0], m[1]);
    d[n - 1] = endSlope(h[n - 2], h[n - 3], m[n - 2], m[n - 3]);
  }
  return at.map((x) => {
    let k = 0;
    while (k < n - 2 && x > xs[k + 1]) k++;
    const t = (x - xs[k]) / h[k];
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h[k] * d[k] + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h[k] * d[k + 1];
  });
}

/** The tangent at an end point (scipy's three-point rule, kept monotone). */
function endSlope(h0: number, h1: number, m0: number, m1: number): number {
  const d = ((2 * h0 + h1) * m0 - h0 * m1) / (h0 + h1);
  if (Math.sign(d) !== Math.sign(m0)) return 0;
  if (Math.sign(m0) !== Math.sign(m1) && Math.abs(d) > Math.abs(3 * m0)) return 3 * m0;
  return d;
}

type Seen = ClubMark & { pos: Pt };
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// Rounded to 0.1 px to keep the saved analysis small; −0 becomes 0, as it would in a backup file.
const r1 = (x: number) => Math.round(x * 10) / 10 + 0;

/**
 * spec 8.4: Claude's marks to the path drawn on the swing, one point per clip frame. Hidden and
 * off-the-picture marks are gaps, marks that jump away from both neighbours are dropped, the rest
 * are joined with PCHIP, and a stretch longer than 0.35 s with no mark starts a new segment.
 * `handsAt` gives the hands (midpoint of the wrists, video pixels) at a clip frame.
 */
export function cleanClubPath(marks: ClubMark[], handsAt: (frame: number) => Pt | null, fps: number, frameHeight: number): ClubPath {
  const sorted = [...marks].sort((a, b) => a.frame - b.frame);
  const seen: Seen[] = [];
  for (const m of sorted) {
    const usable = m.pos !== null && (m.status === 'visible' || m.status === 'blurred');
    if (usable && seen[seen.length - 1]?.frame !== m.frame) seen.push(m as Seen);
  }
  const kept = dropOutliers(seen, handsAt, (SLACK_PX_1920 * frameHeight) / 1920);

  const runs: Seen[][] = [];
  for (const m of kept) {
    const run = runs[runs.length - 1];
    if (run && m.frame - run[run.length - 1].frame <= MAX_GAP_S * fps + EPS) run.push(m);
    else runs.push([m]);
  }
  const segments = runs.map((run) => {
    const xs = run.map((m) => m.frame);
    const frames = Array.from({ length: xs[xs.length - 1] - xs[0] + 1 }, (_, k) => xs[0] + k);
    const px = pchip(xs, run.map((m) => m.pos[0]), frames);
    const py = pchip(xs, run.map((m) => m.pos[1]), frames);
    return { startFrame: xs[0], points: frames.map((_, k): Pt => [r1(px[k]), r1(py[k])]) };
  });
  return { marks: sorted, segments };
}

/** Drop the worst outlier, look again, until none is left, so one bad mark can't take a good neighbour with it. */
function dropOutliers(marks: Seen[], handsAt: (frame: number) => Pt | null, slackPx: number): Seen[] {
  let kept = marks;
  for (;;) {
    let worst = -1;
    let worstBy = 0;
    for (let k = 1; k < kept.length - 1; k++) {
      const by = outlierBy(kept[k - 1], kept[k], kept[k + 1], handsAt, slackPx);
      if (by > worstBy) {
        worst = k;
        worstBy = by;
      }
    }
    if (worst < 0) return kept;
    kept = kept.filter((_, k) => k !== worst);
  }
}

/** How many pixels a mark is past the outlier tests; 0 when it passes either. */
function outlierBy(prev: Seen, mark: Seen, next: Seen, handsAt: (frame: number) => Pt | null, slackPx: number): number {
  // spec 8.4: a jump of more than 3 × the hands' movement + 40 px from both neighbours. Hands not
  // tracked on a frame count as still, so the club's own path (below) decides.
  const jumps = (other: Seen) => {
    const a = handsAt(mark.frame);
    const b = handsAt(other.frame);
    return dist(mark.pos, other.pos) > 3 * (a && b ? dist(a, b) : 0) + slackPx;
  };
  if (!jumps(prev) || !jumps(next)) return 0;
  // Ruling (Task 7): that test alone drops 7 of the 31 real marks on the golden swing, where the
  // club whips round much faster than the hands (494 px against 10 px at 13.53–13.6 s); it came from
  // the session's frame-by-frame shaft finder, where it was only a cost. So a mark must also sit
  // further from where its neighbours put it than they are apart (+ the slack): the club's own
  // path can't explain it.
  const a = (mark.frame - prev.frame) / (next.frame - prev.frame);
  const expected: Pt = [prev.pos[0] + (next.pos[0] - prev.pos[0]) * a, prev.pos[1] + (next.pos[1] - prev.pos[1]) * a];
  return Math.max(0, dist(mark.pos, expected) - dist(prev.pos, next.pos) - slackPx);
}

/** spec 8.5: the mean distance, in video pixels, between the path and reference marks on the frames it covers. */
export function meanErrorPx(path: ClubPath, reference: { frame: number; pos: Pt }[]): { meanPx: number | null; compared: number; uncovered: number } {
  let sum = 0;
  let compared = 0;
  let uncovered = 0;
  for (const r of reference) {
    const s = path.segments.find((seg) => r.frame >= seg.startFrame && r.frame < seg.startFrame + seg.points.length);
    if (!s) {
      uncovered++;
      continue;
    }
    sum += dist(s.points[r.frame - s.startFrame], r.pos);
    compared++;
  }
  return { meanPx: compared ? sum / compared : null, compared, uncovered };
}
