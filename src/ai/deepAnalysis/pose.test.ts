import { describe, expect, it } from 'vitest';
import { maskTopRow } from './pose';

describe('top of the head from the segmentation mask (spec 5.1a)', () => {
  // A 540 × 960 mask for a 540 × 960 frame. The head starts at row 200 around x = 270; a raised
  // club or hand reaches row 120 at x 400–420, outside the head's columns.
  const W = 540;
  const H = 960;
  const mask = new Float32Array(W * H);
  const paint = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mask[y * W + x] = 0.9;
  };
  paint(250, 290, 200, 960); // head and body
  paint(400, 420, 120, 400); // the club, off to the side

  it('looks only in the columns within ±60 px (at 1920 px tall) of the head', () => {
    expect(maskTopRow(mask, W, H, W, H, 270)).toBe(200);
  });
  it('scales the answer from mask rows to frame pixels', () => {
    expect(maskTopRow(mask, W, H, W * 2, H * 2, 540)).toBe(400);
  });
  it('gives nothing when the head columns are empty', () => {
    expect(maskTopRow(mask, W, H, W, H, 100)).toBeNull();
  });
});
