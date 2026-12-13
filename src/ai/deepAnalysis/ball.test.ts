import { describe, expect, it } from 'vitest';
import type { ImageLike } from './camera';
import { ballAtTap, findBlobs, findFlightPoint, impactFromBall, isBallColour, isWhiteBall, isYellowBall, pickAddressBall, trackBall } from './ball';

type Rgb = [number, number, number];
const YELLOW: Rgb = [230, 220, 40]; // hue 57°, saturation 0.83, value 0.9
const WHITE: Rgb = [245, 245, 240];
const MAT: Rgb = [70, 120, 60]; // green mat: hue 110°
const PINK: Rgb = [240, 120, 180];

// 540 × 960 frames (half of 1080 × 1920): areas scale by 0.25 and distances by 0.5.
const W = 540;
const H = 960;

interface Shape {
  colour: Rgb;
  disc?: { x: number; y: number; r: number };
  rect?: { x0: number; y0: number; x1: number; y1: number };
}
function frame(shapes: Shape[]): ImageLike {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let c = MAT;
      for (const s of shapes) {
        if (s.disc && (x - s.disc.x) ** 2 + (y - s.disc.y) ** 2 <= s.disc.r ** 2) c = s.colour;
        if (s.rect && x >= s.rect.x0 && x < s.rect.x1 && y >= s.rect.y0 && y < s.rect.y1) c = s.colour;
      }
      const i = (y * W + x) * 4;
      [data[i], data[i + 1], data[i + 2]] = c;
      data[i + 3] = 255;
    }
  return { data, width: W, height: H };
}
const ball = (x: number, y: number, colour: Rgb = YELLOW): Shape => ({ colour, disc: { x, y, r: 5 } });
const whole = { x0: 0, y0: 0, x1: W, y1: H };

describe('ball colours (spec 7)', () => {
  it('accepts a yellow or a white ball', () => {
    expect(isYellowBall(...YELLOW)).toBe(true);
    expect(isWhiteBall(...WHITE)).toBe(true);
    expect(isBallColour(...YELLOW) && isBallColour(...WHITE)).toBe(true);
  });
  it('rejects the mat, an orange shoe, a dark shadow and light grey', () => {
    expect(isBallColour(...MAT)).toBe(false);
    expect(isBallColour(230, 90, 40)).toBe(false); // hue 16°
    expect(isYellowBall(60, 55, 10)).toBe(false); // value 0.24, under 0.27
    expect(isWhiteBall(200, 200, 200)).toBe(false); // value 0.78, under 0.85
  });
});

describe('finding blobs (spec 7)', () => {
  it('keeps round blobs of 15–1500 px (at 1920 px tall) and finds their centre', () => {
    const img = frame([
      ball(100, 700),
      { colour: YELLOW, rect: { x0: 300, y0: 800, x1: 340, y1: 804 } }, // a line: 10 to 1
      { colour: YELLOW, rect: { x0: 400, y0: 600, x1: 401, y1: 601 } }, // 1 px: too small
      { colour: YELLOW, rect: { x0: 400, y0: 820, x1: 460, y1: 880 } }, // 3600 px: too big
    ]);
    const blobs = findBlobs(img, whole, null, isBallColour);
    expect(blobs).toHaveLength(1);
    expect(blobs[0].x).toBeCloseTo(100, 1);
    expect(blobs[0].y).toBeCloseTo(700, 1);
  });
});

describe('the ball at address (spec 7)', () => {
  const golfer = { x0: 250, y0: 200, x1: 450, y1: 900 };
  it('picks the round ball in the lower half, outside the golfer', () => {
    const img = frame([
      ball(350, 600), // a yellow logo on the golfer's shirt
      ball(100, 300), // something yellow in the top half
      { colour: YELLOW, rect: { x0: 55, y0: 845, x1: 65, y1: 855 } }, // a square block: less round
      ball(150, 800, WHITE),
    ]);
    const found = pickAddressBall(img, golfer)!;
    expect(found.colour).toBe('white');
    expect(found.pos[0]).toBeCloseTo(150, 1);
    expect(found.pos[1]).toBeCloseTo(800, 1);
  });
  it('finds nothing when no ball-coloured blob is there', () => {
    expect(pickAddressBall(frame([]), golfer)).toBeNull();
  });
  it('finds a ball of any colour from a tap (spec 7: ask the golfer to tap it)', () => {
    const found = ballAtTap(frame([ball(150, 800, PINK)]), [152, 803])!;
    expect(found.pos[0]).toBeCloseTo(150, 1);
    expect(found.pos[1]).toBeCloseTo(800, 1);
    expect(found.test(...PINK)).toBe(true);
    expect(found.test(...MAT)).toBe(false);
  });
});

describe('following the ball (spec 7)', () => {
  it('finds the ball within ±60 px (at 1920 px tall) of where it was', () => {
    const p = trackBall(frame([ball(160, 790)]), [150, 800], isBallColour)!;
    expect(p[0]).toBeCloseTo(160, 1);
    expect(p[1]).toBeCloseTo(790, 1);
    expect(trackBall(frame([ball(185, 800)]), [150, 800], isBallColour)).toBeNull(); // 35 px away at 960 tall
  });
  it('takes the nearest blob when two are in range', () => {
    const p = trackBall(frame([ball(140, 790), ball(170, 815)]), [150, 800], isBallColour)!;
    expect(p[0]).toBeCloseTo(140, 1);
  });
});

describe('impact from the ball (spec 5.5)', () => {
  const at: [number, number] = [150, 800];
  it('uses the last frame on the mat before the ball is gone for good', () => {
    // Hidden by the club for one frame (403), back at 404–405, then gone.
    const r = impactFromBall([at, at, at, null, at, at, null, null, null], 400, 30)!;
    expect(r.lastOnMatFrame).toBe(405);
    expect(r.lastOnMatTime).toBeCloseTo(405 / 30, 9);
    expect(r.firstGoneTime).toBeCloseTo(406 / 30, 9);
  });
  it('gives nothing when the ball never leaves or was never seen', () => {
    expect(impactFromBall([at, at, null, at], 0, 30)).toBeNull();
    expect(impactFromBall([null, null], 0, 30)).toBeNull();
  });
});

describe('ball flight (spec 7)', () => {
  const onMat: [number, number] = [150, 800];
  it('finds the ball in a 30° cone above where it sat', () => {
    const p = findFlightPoint(frame([ball(160, 700)]), onMat, null, isBallColour)!; // 5.7° off vertical
    expect(p[0]).toBeCloseTo(160, 1);
    const next = findFlightPoint(frame([ball(168, 620), ball(158, 760)]), onMat, p, isBallColour)!;
    expect(next[1]).toBeCloseTo(620, 1); // further on, not back towards the mat
  });
  it('ignores blobs outside the cone', () => {
    expect(findFlightPoint(frame([ball(230, 720)]), onMat, null, isBallColour)).toBeNull(); // 45° off vertical
  });
});
