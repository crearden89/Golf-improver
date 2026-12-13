/**
 * Correcting for the camera (spec 4): the phone's tilt from the grass line, and its shake from a
 * patch of mat. Pure maths on RGBA pixel arrays (an ImageData has this shape), so it is unit-tested.
 * Every pixel constant is written for a 1920 px tall frame and scaled by frameHeight / 1920.
 */
import type { Pt } from '../../domain/deepMetrics';

export interface ImageLike {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** A rectangle in frame pixels: x0 and y0 included, x1 and y1 not. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Hue in degrees (0–360), saturation and value (0–1). */
export function toHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = 60 * ((((g - b) / d) % 6) + 6) % 360;
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  return [h, max === 0 ? 0 : d / max, max / 255];
}

/** spec 4: bright grass is hue 60–110°, saturation over 0.35 and value over 0.5. */
export function isGrass(r: number, g: number, b: number): boolean {
  const [h, s, v] = toHsv(r, g, b);
  return h >= 60 && h <= 110 && s > 0.35 && v > 0.5;
}

export interface GrassLine {
  slope: number;
  intercept: number;
  /** The phone's tilt: the slope's angle (spec 4). */
  rollRad: number;
  /** Columns in the final fit. */
  columns: number;
}

const MIN_GRASS_COLUMNS = 12;

function fitLine(xs: number[], ys: number[]): { slope: number; intercept: number } {
  const n = xs.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

/**
 * spec 4: where the bright grass starts below the trees, searched from 20% to 47% of the frame
 * height, one column every 10 px, skipping the golfer's box plus 40 px. Fit a line, drop points
 * more than 10 px off it, refit. The drop and refit repeat until no more points drop out: a clump
 * of sunlit leaves can drag the first line so far that one pass keeps only a short stretch of real
 * grass. On a clean frame the second pass keeps the same points, so the answer is the spec's.
 * Null when fewer than 12 columns find grass, or fewer than 12 survive.
 */
export function grassLine(img: ImageLike, golferBox: Box | null): GrassLine | null {
  const { width: W, height: H, data } = img;
  const scale = H / 1920;
  const step = Math.max(1, Math.round(10 * scale));
  const margin = 40 * scale;
  const yFrom = Math.round(0.2 * H);
  const yTo = Math.round(0.47 * H);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let x = step; x < W; x += step) {
    if (golferBox && x >= golferBox.x0 - margin && x <= golferBox.x1 + margin) continue;
    for (let y = yFrom; y <= yTo; y++) {
      const i = (y * W + x) * 4;
      if (isGrass(data[i], data[i + 1], data[i + 2])) {
        xs.push(x);
        ys.push(y);
        break;
      }
    }
  }
  if (xs.length < MIN_GRASS_COLUMNS) return null;
  let line = fitLine(xs, ys);
  let kept = xs.length;
  for (let pass = 0; pass < 10; pass++) {
    const near = xs.map((x, i) => Math.abs(ys[i] - (line.slope * x + line.intercept)) <= 10 * scale);
    const count = near.filter(Boolean).length;
    if (count < MIN_GRASS_COLUMNS) return null;
    line = fitLine(
      xs.filter((_, i) => near[i]),
      ys.filter((_, i) => near[i]),
    );
    if (count === kept && pass > 0) break;
    kept = count;
  }
  return { ...line, rollRad: Math.atan(line.slope), columns: kept };
}

/**
 * spec 4: frames without a grass line take the clip's median tilt, then the tilt is smoothed over
 * 9 frames (centred, ends repeated). With no grass line anywhere, the tilt is 0 and marked low.
 */
export function smoothRolls(perFrame: (number | null)[]): { rollRad: number[]; confidence: 'normal' | 'low' } {
  const known = perFrame.filter((r): r is number => r !== null).sort((a, b) => a - b);
  if (known.length === 0) return { rollRad: perFrame.map(() => 0), confidence: 'low' };
  const median = known.length % 2 ? known[(known.length - 1) / 2] : (known[known.length / 2 - 1] + known[known.length / 2]) / 2;
  const filled = perFrame.map((r) => r ?? median);
  const k = 4;
  const pad = [...Array<number>(k).fill(filled[0]), ...filled, ...Array<number>(k).fill(filled[filled.length - 1])];
  return { rollRad: filled.map((_, i) => pad.slice(i, i + 9).reduce((s, x) => s + x, 0) / 9), confidence: 'normal' };
}

/** Grey levels of a rectangle, for matching it in later frames. */
export interface Patch {
  box: Box;
  grey: Float32Array;
}

const greyAt = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

export function greyPatch(img: ImageLike, box: Box): Patch {
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const grey = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grey[y * w + x] = greyAt(img.data, ((box.y0 + y) * img.width + box.x0 + x) * 4);
  return { box, grey };
}

/**
 * spec 4: how far the patch has moved in this frame, trying every offset within ±40 px (at 1920 px
 * tall) and comparing every 4th pixel of the patch. Offsets are tried ring by ring outwards from
 * `around` (the last frame's shift), so the best match usually turns up first and every other
 * offset gives up after a row or two: the same answer as trying them in any order, many times faster.
 */
export function blockMatch(ref: Patch, img: ImageLike, box: Box = ref.box, around: Pt = [0, 0]): Pt {
  const limit = Math.round((40 * img.height) / 1920);
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  // Grey levels of the whole area searched, worked out once rather than at every offset.
  const gx0 = Math.max(0, box.x0 - limit);
  const gy0 = Math.max(0, box.y0 - limit);
  const gx1 = Math.min(img.width, box.x1 + limit);
  const gy1 = Math.min(img.height, box.y1 + limit);
  const gw = gx1 - gx0;
  const grey = new Float32Array(Math.max(0, gw * (gy1 - gy0)));
  for (let y = gy0; y < gy1; y++) for (let x = gx0; x < gx1; x++) grey[(y - gy0) * gw + x - gx0] = greyAt(img.data, (y * img.width + x) * 4);

  const offsets: Pt[] = [];
  for (let dy = -limit; dy <= limit; dy++)
    for (let dx = -limit; dx <= limit; dx++) if (box.x0 + dx >= gx0 && box.x1 + dx <= gx1 && box.y0 + dy >= gy0 && box.y1 + dy <= gy1) offsets.push([dx, dy]);
  const ring = (p: Pt) => Math.max(Math.abs(p[0] - around[0]), Math.abs(p[1] - around[1]));
  offsets.sort((a, b) => ring(a) - ring(b));

  let best: Pt = [0, 0];
  let bestSad = Infinity;
  for (const [dx, dy] of offsets) {
    let sad = 0;
    for (let y = 0; y < h && sad < bestSad; y += 4) {
      const row = (box.y0 + dy + y - gy0) * gw + box.x0 + dx - gx0;
      for (let x = 0; x < w; x += 4) sad += Math.abs(grey[row + x] - ref.grey[y * w + x]);
    }
    if (sad < bestSad) {
      bestSad = sad;
      best = [dx, dy];
    }
  }
  return best;
}

/**
 * spec 4: a 270 × 300 px patch of mat beside the ball, on the side away from the golfer (the session
 * used x 60–330, y 1350–1650 for a ball at 371, 1473), kept inside the frame.
 */
export function matPatchBox(ball: Pt, golferBox: Box, frameWidth: number, frameHeight: number): Box {
  const s = frameHeight / 1920;
  const w = Math.round(270 * s);
  const h = Math.round(300 * s);
  const gap = Math.round(40 * s);
  const golferRight = (golferBox.x0 + golferBox.x1) / 2 > ball[0];
  let x0 = golferRight ? Math.round(ball[0]) - gap - w : Math.round(ball[0]) + gap;
  let y0 = Math.round(ball[1] - 120 * s);
  x0 = Math.min(Math.max(0, x0), frameWidth - w);
  y0 = Math.min(Math.max(0, y0), frameHeight - h);
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

/**
 * spec 4: the ball's shift while it sits on the mat, the mat patch's shift elsewhere, and the
 * nearest known shift where neither was measured (0 when nothing was).
 */
export function combineShifts(ballShift: (Pt | null)[], matShift: (Pt | null)[]): Pt[] {
  const direct = ballShift.map((b, i) => b ?? matShift[i] ?? null);
  const firstKnown = direct.find((p) => p !== null) ?? ([0, 0] as Pt);
  let last: Pt = firstKnown;
  return direct.map((p) => (last = p ?? last));
}
