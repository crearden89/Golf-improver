import { describe, expect, it } from 'vitest';
import type { Pt } from '../domain/deepMetrics';
import type { DeepSwing } from '../domain/types';
import { OVERLAY_COLOURS, bodySegments, cropAround, keyStills, pointsAt } from './overlay';

describe('lead and trail colours (spec 11)', () => {
  it('draws a left-hander’s right arm and leg as the lead side', () => {
    const segs = bodySegments('left');
    const colourOf = (from: string, to: string) => segs.find((s) => s.from === from && s.to === to)?.colour;
    expect(colourOf('right_shoulder', 'right_elbow')).toBe(OVERLAY_COLOURS.lead);
    expect(colourOf('right_knee', 'right_ankle')).toBe(OVERLAY_COLOURS.lead);
    expect(colourOf('left_elbow', 'left_wrist')).toBe(OVERLAY_COLOURS.trail);
    expect(colourOf('left_hip', 'left_knee')).toBe(OVERLAY_COLOURS.trail);
  });
  it('mirrors for a right-hander, so the colours mean the same for every golfer', () => {
    const segs = bodySegments('right');
    expect(segs.find((s) => s.from === 'left_shoulder' && s.to === 'left_elbow')?.colour).toBe(OVERLAY_COLOURS.lead);
    expect(segs.find((s) => s.from === 'right_hip' && s.to === 'right_knee')?.colour).toBe(OVERLAY_COLOURS.trail);
  });
  it('draws arms, legs, a thin shoulder line and hip line, and the back in white', () => {
    const segs = bodySegments('left');
    expect(segs.filter((s) => s.colour === OVERLAY_COLOURS.lead || s.colour === OVERLAY_COLOURS.trail)).toHaveLength(8);
    expect(segs.filter((s) => s.thin).map((s) => `${s.from}-${s.to}`)).toEqual(['left_shoulder-right_shoulder', 'left_hip-right_hip']);
    expect(segs.filter((s) => s.colour === OVERLAY_COLOURS.back && !s.thin).map((s) => `${s.from}-${s.to}`)).toEqual(['hips-shoulders', 'shoulders-head']);
  });
});

describe('cropping a still to the golfer (spec 12)', () => {
  const body: Pt[] = [
    [600, 700],
    [800, 1700],
    [500, 1100],
    [370, 1470], // the ball
  ];
  it('keeps every point, with room around them, at the still’s shape', () => {
    const c = cropAround(body, 1080, 1920, 3 / 4);
    expect((c.x1 - c.x0) / (c.y1 - c.y0)).toBeCloseTo(3 / 4, 2);
    for (const [x, y] of body) {
      expect(x).toBeGreaterThan(c.x0);
      expect(x).toBeLessThan(c.x1);
      expect(y).toBeGreaterThan(c.y0);
      expect(y).toBeLessThan(c.y1);
    }
  });
  it('stays inside the frame, shrinking to fit when it must', () => {
    const c = cropAround([[20, 30], [1060, 1900]], 1080, 1920, 3 / 4);
    expect(c.x0).toBeGreaterThanOrEqual(0);
    expect(c.y0).toBeGreaterThanOrEqual(0);
    expect(c.x1).toBeLessThanOrEqual(1080);
    expect(c.y1).toBeLessThanOrEqual(1920);
    expect((c.x1 - c.x0) / (c.y1 - c.y0)).toBeCloseTo(3 / 4, 2);
  });
  it('uses the whole frame when there are no points', () => {
    expect(cropAround([], 1080, 1920, 9 / 16)).toEqual({ x0: 0, y0: 0, x1: 1080, y1: 1920 });
  });
});

describe('the tracking-check stills (spec "User flow" 3.2)', () => {
  const swing = {
    window: { startFrame: 273, endFrame: 570 },
    keyFrames: { address: [294, 308], takeaway: 315, top: 377, downswingStart: 379, impact: 412, finish: 457 },
    frames: { left_wrist: Array.from({ length: 298 }, (_, i) => (i === 412 - 273 ? [600, 1300] : null)), right_wrist: [] },
  } as unknown as DeepSwing;
  it('shows set-up (the middle of address), the top and impact', () => {
    expect(keyStills(swing)).toEqual([
      { name: 'Set-up', frame: 301 },
      { name: 'Top', frame: 377 },
      { name: 'Impact', frame: 412 },
    ]);
  });
  it('reads the joints on a clip frame, leaving out the ones not found', () => {
    expect(pointsAt(swing, 412)).toEqual({ left_wrist: [600, 1300] });
    expect(pointsAt(swing, 300)).toEqual({});
    expect(pointsAt(swing, 900)).toEqual({});
  });
});
