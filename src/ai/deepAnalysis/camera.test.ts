import { describe, expect, it } from 'vitest';
import { blockMatch, combineShifts, grassLine, greyPatch, isGrass, matPatchBox, smoothRolls, toHsv, type ImageLike } from './camera';

const SKY: [number, number, number] = [90, 140, 220];
const GRASS: [number, number, number] = [110, 180, 60]; // hue 95°, sat 0.67, value 0.71
const GREY: [number, number, number] = [120, 120, 120];

function image(width: number, height: number, paint: (x: number, y: number) => [number, number, number]): ImageLike {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  return { data, width, height };
}

describe('colours', () => {
  it('converts to hue in degrees, saturation and value', () => {
    expect(toHsv(255, 255, 0)).toEqual([60, 1, 1]);
    expect(toHsv(0, 128, 0)[0]).toBeCloseTo(120, 6);
    expect(toHsv(128, 128, 128)).toEqual([0, 0, 128 / 255]);
  });
  it('counts bright yellow-green as grass but not sky or a dull shadow (spec 4)', () => {
    expect(isGrass(...GRASS)).toBe(true);
    expect(isGrass(...SKY)).toBe(false);
    expect(isGrass(40, 70, 20)).toBe(false); // too dark
  });
});

describe('phone tilt from the grass line (spec 4)', () => {
  // 540 × 960 frame (half of 1080 × 1920): the grass line tilts 2°, the golfer stands in the middle.
  const W = 540;
  const H = 960;
  const slope = Math.tan((2 * Math.PI) / 180);
  const lineY = (x: number) => 0.33 * H + slope * (x - W / 2);
  const golfer = { x0: 220, y0: 150, x1: 330, y1: 900 };
  const frame = (extra?: (x: number, y: number) => [number, number, number] | null) =>
    image(W, H, (x, y) => {
      const e = extra?.(x, y);
      if (e) return e;
      if (x >= golfer.x0 && x <= golfer.x1 && y >= golfer.y0) return GREY;
      return y >= lineY(x) ? GRASS : SKY;
    });

  it('measures the tilt from columns either side of the golfer', () => {
    const line = grassLine(frame(), golfer)!;
    expect(line.rollRad).toBeCloseTo(Math.atan(slope), 3);
    expect(line.columns).toBeGreaterThanOrEqual(12);
    // The first grass pixel in a column is up to 1 px below the true line.
    expect(Math.abs(line.slope * 100 + line.intercept - lineY(100))).toBeLessThan(1);
  });
  it('drops columns more than 10 px off the line before refitting', () => {
    // Three bright-green patches in the trees well above the grass line.
    const trees = (x: number, y: number): [number, number, number] | null => (x >= 20 && x <= 50 && y >= 0.21 * H && y <= 0.23 * H ? GRASS : null);
    expect(grassLine(frame(trees), golfer)!.rollRad).toBeCloseTo(Math.atan(slope), 3);
  });
  it('gives nothing when fewer than 12 columns find grass', () => {
    expect(grassLine(image(W, H, () => SKY), golfer)).toBeNull();
  });
});

describe('smoothing the tilt (spec 4)', () => {
  it('fills frames with no grass line from the clip’s median, then smooths over 9 frames', () => {
    const r = smoothRolls([0.03, null, 0.03, 0.03, 0.04, 0.03, 0.03, 0.03, 0.03, 0.03]);
    expect(r.confidence).toBe('normal');
    expect(r.rollRad).toHaveLength(10);
    expect(r.rollRad[1]).toBeCloseTo(0.03 + 0.01 / 9, 9);
  });
  it('uses 0 and low confidence when no frame has a grass line', () => {
    expect(smoothRolls([null, null, null])).toEqual({ rollRad: [0, 0, 0], confidence: 'low' });
  });
});

describe('camera shake (spec 4)', () => {
  // A textured mat: a fixed pseudo-random pattern, so a patch matches in exactly one place.
  const noise = (x: number, y: number): [number, number, number] => {
    const v = ((x * 73856093) ^ (y * 19349663)) >>> 0;
    const g = (v % 200) + 30;
    return [g, g, g];
  };
  const W = 540;
  const H = 960;
  const address = image(W, H, noise);
  const moved = (dx: number, dy: number) => image(W, H, (x, y) => noise(x - dx, y - dy));

  it('finds how far a patch of mat moved, within ±40 px at 1920 px tall', () => {
    const box = { x0: 60, y0: 600, x1: 195, y1: 750 };
    const ref = greyPatch(address, box);
    expect(blockMatch(ref, moved(7, -5), box)).toEqual([7, -5]);
    expect(blockMatch(ref, moved(-18, 12), box)).toEqual([-18, 12]);
  });
  it('looks near the last shift first, and everywhere when the patch has jumped further', () => {
    const box = { x0: 60, y0: 600, x1: 195, y1: 750 };
    const ref = greyPatch(address, box);
    expect(blockMatch(ref, moved(9, -4), box, [8, -3])).toEqual([9, -4]);
    // 18 px from the last shift: past the nearby search, inside the ±40 px (at 1920 px tall) limit.
    expect(blockMatch(ref, moved(-18, 12), box, [0, 0])).toEqual([-18, 12]);
  });
  it('places the mat patch beside the ball, away from the golfer', () => {
    // Golfer to the right of the ball: the patch sits to the left. Sizes scale with frame height.
    const left = matPatchBox([371, 1473], { x0: 600, y0: 500, x1: 900, y1: 1700 }, 1080, 1920);
    expect(left.x1).toBeLessThan(371);
    expect(left.x1 - left.x0).toBe(270);
    expect(left.y1 - left.y0).toBe(300);
    const right = matPatchBox([700, 1473], { x0: 100, y0: 500, x1: 400, y1: 1700 }, 1080, 1920);
    expect(right.x0).toBeGreaterThan(700);
  });
  it('uses the ball’s shift while it is on the mat and the mat’s elsewhere', () => {
    expect(
      combineShifts(
        [null, [0, 0], [2, 1], null],
        [[1, 1], [0, 0], [9, 9], [3, 2]],
      ),
    ).toEqual([
      [1, 1],
      [0, 0],
      [2, 1],
      [3, 2],
    ]);
    expect(combineShifts([null, null], [null, null])).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });
});
