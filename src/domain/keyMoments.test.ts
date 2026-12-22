import { describe, expect, it } from 'vitest';
// Tests may read the golden files; the app never imports from docs/ (spec 13.1).
import landmarksRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.landmarks.json?raw';
import type { Pt } from './deepMetrics';
import type { DeepSwing } from './types';
import { KEY_MOMENTS, MOMENT_NAMES, keyMoments } from './keyMoments';

const track = JSON.parse(landmarksRaw) as { landmarks: Record<string, (Pt | null)[]> };
type Swing = Pick<DeepSwing, 'window' | 'keyFrames' | 'frames'>;
/** The golden swing's key frames (expected.json), as the app saves them. */
const golden: Swing = {
  window: { startFrame: 0, endFrame: track.landmarks.left_wrist.length - 1 },
  keyFrames: { address: [294, 308], takeaway: 315, top: 377, downswingStart: 379, impact: 412, finish: 457 },
  frames: track.landmarks,
};

/** A made-up swing over frames 100–140: the hips stay at 1000 px, and handsY gives the hands' height. */
function made(handsY: (frame: number) => number | null): Swing {
  const series = (y: (f: number) => number | null) => Array.from({ length: 41 }, (_, k): Pt | null => (y(100 + k) === null ? null : [500, y(100 + k) as number]));
  return {
    window: { startFrame: 100, endFrame: 140 },
    keyFrames: { address: [100, 104], takeaway: 106, top: 118, downswingStart: 120, impact: 130, finish: 138 },
    frames: { left_wrist: series(handsY), right_wrist: series(handsY), left_hip: series(() => 1000), right_hip: series(() => 1000) },
  };
}
const line = (f: number, [f0, y0]: [number, number], [f1, y1]: [number, number]) => y0 + ((y1 - y0) * (f - f0)) / (f1 - f0);

describe('the key moments of a swing (upgrade design, "What the coach sees")', () => {
  it('finds all six on the golden swing, halfway being the hands level with the hips', () => {
    // Going back the hands are 4 px below the hips at 328 and 17 px above at 329; coming down, 18 px above at 405 and 8 px below at 406.
    expect(keyMoments(golden)).toEqual([
      { key: 'setup', frame: 301 },
      { key: 'halfwayBack', frame: 328 },
      { key: 'top', frame: 377 },
      { key: 'halfwayDown', frame: 406 },
      { key: 'impact', frame: 412 },
      { key: 'finish', frame: 457 },
    ]);
  });

  it('takes the frame closest to level, going back and coming down', () => {
    // 1120 px at takeaway up to 600 px at the top, then back down to 1100 px at impact.
    const swing = made((f) => (f <= 106 ? 1120 : f <= 118 ? line(f, [106, 1120], [118, 600]) : f <= 120 ? 600 : f <= 130 ? line(f, [120, 600], [130, 1100]) : 700));
    // Going back it passes 1000 px at 108.77, coming down at 128.
    expect(keyMoments(swing).filter((m) => m.key.startsWith('halfway'))).toEqual([
      { key: 'halfwayBack', frame: 109 },
      { key: 'halfwayDown', frame: 128 },
    ]);
  });

  it('leaves out a moment it can’t find rather than guess', () => {
    const rest = ['setup', 'top', 'impact', 'finish'];
    // The hands start above the hips and stay there.
    expect(keyMoments(made(() => 800)).map((m) => m.key)).toEqual(rest);
    // The hands were never tracked.
    expect(keyMoments(made(() => null)).map((m) => m.key)).toEqual(rest);
    expect(keyMoments({ ...golden, frames: {} }).map((m) => m.key)).toEqual(rest);
  });

  it('has a plain name for every moment', () => {
    expect(KEY_MOMENTS.map((k) => MOMENT_NAMES[k])).toEqual(['Set-up', 'Halfway back', 'Top', 'Halfway down', 'Impact', 'Finish']);
  });
});
