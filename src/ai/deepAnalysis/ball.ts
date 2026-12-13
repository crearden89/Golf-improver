/**
 * The ball (spec 7): find it on the mat at address, follow it until it's gone for good (spec 5.5
 * impact), and look for it in the air just after impact. Pure maths on RGBA pixel arrays, so it is
 * unit-tested. Sizes and distances are written for a 1920 px tall frame and scaled by height / 1920.
 */
import type { Pt } from '../../domain/deepMetrics';
import { toHsv, type Box, type ImageLike } from './camera';

export type ColourTest = (r: number, g: number, b: number) => boolean;
export type BallColour = 'yellow' | 'white';

/** spec 7: a yellow range ball — hue 36–66°, saturation ≥ 0.59, value ≥ 0.27. */
export function isYellowBall(r: number, g: number, b: number): boolean {
  const [h, s, v] = toHsv(r, g, b);
  return h >= 36 && h <= 66 && s >= 0.59 && v >= 0.27;
}

/** spec 7: a white ball — saturation ≤ 0.2, value ≥ 0.85. */
export function isWhiteBall(r: number, g: number, b: number): boolean {
  const [, s, v] = toHsv(r, g, b);
  return s <= 0.2 && v >= 0.85;
}

export const isBallColour: ColourTest = (r, g, b) => isYellowBall(r, g, b) || isWhiteBall(r, g, b);

export const colourTest = (c: BallColour): ColourTest => (c === 'yellow' ? isYellowBall : isWhiteBall);

export interface Blob {
  /** Centre, frame pixels. */
  x: number;
  y: number;
  area: number;
  width: number;
  height: number;
}

const clip = (box: Box, img: ImageLike): Box => ({
  x0: Math.max(0, Math.floor(box.x0)),
  y0: Math.max(0, Math.floor(box.y0)),
  x1: Math.min(img.width, Math.ceil(box.x1)),
  y1: Math.min(img.height, Math.ceil(box.y1)),
});

/**
 * spec 7: blobs of ball colour inside `region`, 15–1500 px in area and 0.4–2.5 wide-to-tall, with
 * pixels joined to all 8 neighbours (as the session's OpenCV code did). Blobs centred inside
 * `exclude` (the golfer) are left out.
 */
export function findBlobs(img: ImageLike, region: Box, exclude: Box | null, test: ColourTest): Blob[] {
  const s2 = (img.height / 1920) ** 2;
  const r = clip(region, img);
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  if (w <= 0 || h <= 0) return [];
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((r.y0 + y) * img.width + r.x0 + x) * 4;
      if (test(img.data[i], img.data[i + 1], img.data[i + 2])) mask[y * w + x] = 1;
    }
  const blobs: Blob[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue;
    mask[start] = 2;
    stack.push(start);
    let area = 0;
    let sx = 0;
    let sy = 0;
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % w;
      const py = (p - px) / w;
      area++;
      sx += px;
      sy += py;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx;
          const ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (mask[q] === 1) {
            mask[q] = 2;
            stack.push(q);
          }
        }
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const ratio = bw / bh;
    if (area < 15 * s2 || area > 1500 * s2 || ratio < 0.4 || ratio > 2.5) continue;
    const blob = { x: r.x0 + sx / area, y: r.y0 + sy / area, area, width: bw, height: bh };
    if (exclude && blob.x >= exclude.x0 && blob.x <= exclude.x1 && blob.y >= exclude.y0 && blob.y <= exclude.y1) continue;
    blobs.push(blob);
  }
  return blobs;
}

/** How far a blob is from a round ball: its fill should be π/4 of its box, and its box square. */
const unroundness = (b: Blob) => Math.abs(b.area / (b.width * b.height) - Math.PI / 4) + Math.abs(Math.log(b.width / b.height));

/** spec 7: the roundest ball-coloured blob in the lower half of the address frame, outside the golfer's box. */
export function pickAddressBall(img: ImageLike, golferBox: Box | null): { pos: Pt; colour: BallColour } | null {
  const lower: Box = { x0: 0, y0: img.height / 2, x1: img.width, y1: img.height };
  const candidates = (['yellow', 'white'] as const).flatMap((colour) =>
    findBlobs(img, lower, golferBox, colourTest(colour)).map((blob) => ({ blob, colour })),
  );
  if (candidates.length === 0) return null;
  const best = candidates.reduce((a, b) => (unroundness(b.blob) < unroundness(a.blob) ? b : a));
  return { pos: [best.blob.x, best.blob.y], colour: best.colour };
}

const nearest = (blobs: Blob[], to: Pt): Blob | null =>
  blobs.reduce<Blob | null>((best, b) => (best === null || Math.hypot(b.x - to[0], b.y - to[1]) < Math.hypot(best.x - to[0], best.y - to[1]) ? b : best), null);

const around = (p: Pt, half: number): Box => ({ x0: p[0] - half, y0: p[1] - half, x1: p[0] + half + 1, y1: p[1] + half + 1 });

/** spec 7: the ball in this frame, searching ±60 px around where it was; null when it isn't there. */
export function trackBall(img: ImageLike, last: Pt, test: ColourTest): Pt | null {
  const b = nearest(findBlobs(img, around(last, (60 * img.height) / 1920), null, test), last);
  return b ? [b.x, b.y] : null;
}

/** Colours close to one the golfer tapped: any ball colour, not just yellow or white. */
function colourNear(rgb: [number, number, number]): ColourTest {
  const [h, s, v] = toHsv(...rgb);
  if (s < 0.2) {
    return (r, g, b) => {
      const [, s2, v2] = toHsv(r, g, b);
      return s2 <= s + 0.1 && Math.abs(v2 - v) <= 0.2;
    };
  }
  return (r, g, b) => {
    const [h2, s2, v2] = toHsv(r, g, b);
    const dh = Math.abs(h2 - h);
    return Math.min(dh, 360 - dh) <= 15 && Math.abs(s2 - s) <= 0.25 && Math.abs(v2 - v) <= 0.3;
  };
}

/**
 * spec 7: "If no ball is found at address, ask the golfer to tap it." The ball's colour is the
 * middle colour of the 5 × 5 pixels under the tap; the ball is the nearest blob of that colour
 * within ±60 px.
 */
export function ballAtTap(img: ImageLike, tap: Pt): { pos: Pt; test: ColourTest } | null {
  const channels: [number[], number[], number[]] = [[], [], []];
  for (let y = Math.round(tap[1]) - 2; y <= Math.round(tap[1]) + 2; y++)
    for (let x = Math.round(tap[0]) - 2; x <= Math.round(tap[0]) + 2; x++) {
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
      const i = (y * img.width + x) * 4;
      for (let c = 0; c < 3; c++) channels[c].push(img.data[i + c]);
    }
  if (channels[0].length === 0) return null;
  const median = (a: number[]) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];
  const test = colourNear([median(channels[0]), median(channels[1]), median(channels[2])]);
  const b = nearest(findBlobs(img, around(tap, (60 * img.height) / 1920), null, test), tap);
  return b ? { pos: [b.x, b.y], test } : null;
}

/**
 * spec 5.5: the ball's last frame on the mat, before it's gone and never comes back. `found` has
 * one entry per frame from `firstFrame`. Null when the ball never left or was never seen.
 */
export function impactFromBall(
  found: (Pt | null)[],
  firstFrame: number,
  fps: number,
): { lastOnMatFrame: number; lastOnMatTime: number; firstGoneTime: number } | null {
  let k = found.length - 1;
  while (k >= 0 && found[k] === null) k--;
  if (k < 0 || k === found.length - 1) return null;
  const frame = firstFrame + k;
  return { lastOnMatFrame: frame, lastOnMatTime: frame / fps, firstGoneTime: (frame + 1) / fps };
}

const CONE_HALF_RAD = (15 * Math.PI) / 180;

/**
 * spec 7 (drawing only): the ball in the air in one of the 6 frames after impact, inside a 30° cone
 * pointing straight up from where it sat. Each point must be further from the mat than the last.
 */
export function findFlightPoint(img: ImageLike, onMat: Pt, prev: Pt | null, test: ColourTest): Pt | null {
  const reach = onMat[1] * Math.tan(CONE_HALF_RAD);
  const region: Box = { x0: onMat[0] - reach, y0: 0, x1: onMat[0] + reach + 1, y1: onMat[1] };
  const minDist = prev ? Math.hypot(prev[0] - onMat[0], prev[1] - onMat[1]) : (20 * img.height) / 1920;
  const inCone = findBlobs(img, region, null, test).filter((b) => {
    const dx = b.x - onMat[0];
    const dy = onMat[1] - b.y;
    return dy > 0 && Math.atan2(Math.abs(dx), dy) <= CONE_HALF_RAD && Math.hypot(dx, dy) > minDist;
  });
  const b = nearest(inCone, prev ?? onMat);
  return b ? [b.x, b.y] : null;
}
