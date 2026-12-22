import { describe, expect, it } from 'vitest';
// Tests may read the golden files; the app never imports from docs/ (spec 13.1).
import clubheadRaw from '../../../docs/deep-analysis/golden/cam-2026-12-13.clubhead.json?raw';
import landmarksRaw from '../../../docs/deep-analysis/golden/cam-2026-12-13.landmarks.json?raw';
import type { Pt } from '../../domain/deepMetrics';
import type { DeepSwing } from '../../domain/types';
import { clubCrop, stillLayout, swingCrop } from './stills';

const golden = JSON.parse(clubheadRaw) as { frameSize: [number, number]; points: { frame: number; x: number; y: number; status: string }[] };
const track = JSON.parse(landmarksRaw) as { landmarks: Record<string, (Pt | null)[]> };
const [W, H] = golden.frameSize;
/** The golden swing's key frames (expected.json), as the app saves them. */
const goldenSwing: Pick<DeepSwing, 'window' | 'keyFrames' | 'frames'> = {
  window: { startFrame: 0, endFrame: track.landmarks.left_wrist.length - 1 },
  keyFrames: { address: [294, 308], takeaway: 315, top: 377, downswingStart: 379, impact: 412, finish: 457 },
  frames: track.landmarks,
};
const handsAt = (f: number): Pt => {
  const a = track.landmarks.left_wrist[f] as Pt;
  const b = track.landmarks.right_wrist[f] as Pt;
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};

describe('the crop every still shares (upgrade design, "The club line")', () => {
  it('adds half the golfer’s height to the sides and above, and a fifth below', () => {
    const address = { x0: 1400, y0: 1000, x1: 1700, y1: 2000 };
    const top = { x0: 1350, y0: 1050, x1: 1800, y1: 2000 };
    // Together 450 × 1000 px: 500 px more each side and above, 200 px more below.
    expect(clubCrop([address, top], 3840, 2160)).toEqual({ x0: 850, y0: 500, x1: 2300, y1: 2160 });
    expect(clubCrop([address, top], 3840, 3000)).toEqual({ x0: 850, y0: 500, x1: 2300, y1: 2200 });
  });

  it('stops at the edge of the video, and uses all of it when the golfer wasn’t found', () => {
    expect(clubCrop([{ x0: 400, y0: 300, x1: 700, y1: 1600 }, null], 1080, 1920)).toEqual({ x0: 0, y0: 0, x1: 1080, y1: 1860 });
    expect(clubCrop([null, null], 1080, 1920)).toEqual({ x0: 0, y0: 0, x1: 1080, y1: 1920 });
  });

  it('keeps the whole club in the picture on the golden swing, and would for a driver', () => {
    const crop = swingCrop(goldenSwing, W, H);
    const visible = golden.points.filter((p) => p.status === 'visible');
    // The clip is a 7-iron; a driver reaches about a quarter further from the hands.
    for (const reach of [1, 1.25]) {
      let seen = 0;
      for (const p of visible) {
        const [hx, hy] = handsAt(p.frame);
        const x = hx + reach * (p.x - hx);
        const y = hy + reach * (p.y - hy);
        if (x < 0 || x > W || y < 0 || y > H) continue; // outside the video itself
        seen++;
        // At least 40 px from any edge the crop made (the video's own edge can't be helped).
        const room = [crop.x0 > 0 ? x - crop.x0 : Infinity, crop.y0 > 0 ? y - crop.y0 : Infinity, crop.x1 < W ? crop.x1 - x : Infinity, crop.y1 < H ? crop.y1 - y : Infinity];
        expect(Math.min(...room), `frame ${p.frame}, club × ${reach}`).toBeGreaterThanOrEqual(40);
      }
      expect(seen).toBeGreaterThanOrEqual(30);
    }
  });
});

describe('a still’s size and pixels', () => {
  const margin = { left: 52, top: 26, bottom: 30 };

  it('is 1280 px on its long side, margins and all, and turns its own pixels back into video pixels', () => {
    const L = stillLayout({ x0: 100, y0: 200, x1: 1100, y1: 2000 }, margin);
    // 1224 px of height for 1800: the picture is drawn at 0.68.
    expect(L.picture).toEqual({ x: 52, y: 26, width: 680, height: 1224 });
    expect([L.width, L.height]).toEqual([732, 1280]);
    expect(L.toFrame([52, 26])).toEqual([100, 200]);
    expect(L.toFrame([392, 638])).toEqual([600, 1100]);
    expect(L.toFrame([732, 1250])).toEqual([1100, 2000]);
  });

  it('fits a wide crop by its width', () => {
    const L = stillLayout({ x0: 0, y0: 0, x1: 1920, y1: 1080 }, margin);
    expect(L.width).toBe(1280);
    expect(L.picture.height).toBe(Math.round((1080 * 1228) / 1920));
  });

  it('never enlarges a small clip, and keeps room for the caption', () => {
    const L = stillLayout({ x0: 0, y0: 0, x1: 240, y1: 426 }, margin);
    expect(L.picture).toEqual({ x: 52, y: 26, width: 240, height: 426 });
    expect(L.width).toBe(320);
    expect(L.height).toBe(482);
  });
});
