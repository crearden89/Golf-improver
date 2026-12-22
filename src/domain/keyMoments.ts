/**
 * The key moments of a swing (upgrade design of 22/12/2026): the stills Claude's coaching looks at,
 * and the places its notes point back to in the coach player. Pure maths: no React or browser APIs.
 */
import type { DeepSwing } from './types';

export const KEY_MOMENTS = ['setup', 'halfwayBack', 'top', 'halfwayDown', 'impact', 'finish'] as const;
export type MomentKey = (typeof KEY_MOMENTS)[number];

export const MOMENT_NAMES: Record<MomentKey, string> = {
  setup: 'Set-up',
  halfwayBack: 'Halfway back',
  top: 'Top',
  halfwayDown: 'Halfway down',
  impact: 'Impact',
  finish: 'Finish',
};

export interface KeyMoment {
  key: MomentKey;
  /** Clip frame number. */
  frame: number;
}

type Tracked = Pick<DeepSwing, 'window' | 'keyFrames' | 'frames'>;

/** The swing's key moments in time order. One that can't be found is left out, never guessed. */
export function keyMoments(swing: Tracked): KeyMoment[] {
  const { address, takeaway, top, downswingStart, impact, finish } = swing.keyFrames;
  const found: [MomentKey, number | null][] = [
    ['setup', Math.round((address[0] + address[1]) / 2)],
    ['halfwayBack', handsLevelWithHips(swing, takeaway, top, 'rising')],
    ['top', top],
    ['halfwayDown', handsLevelWithHips(swing, downswingStart, impact, 'falling')],
    ['impact', impact],
    ['finish', finish],
  ];
  return found.flatMap(([key, frame]) => (frame === null ? [] : [{ key, frame }]));
}

/**
 * Halfway: the frame, of the two either side, where the hands are closest to the height of the hips as
 * they pass it. Null when they don't pass it that way, or weren't tracked.
 */
function handsLevelWithHips(swing: Tracked, from: number, to: number, way: 'rising' | 'falling'): number | null {
  const { left_wrist, right_wrist, left_hip, right_hip } = swing.frames;
  // Pixels count down the picture, so rising hands start with a positive gap and falling hands with a negative one.
  const side = way === 'rising' ? 1 : -1;
  let before: { frame: number; gap: number } | null = null;
  for (let frame = from; frame < to; frame++) {
    const k = frame - swing.window.startFrame;
    const [lw, rw, lh, rh] = [left_wrist?.[k], right_wrist?.[k], left_hip?.[k], right_hip?.[k]];
    if (!lw || !rw || !lh || !rh) continue;
    const gap = side * ((lw[1] + rw[1]) / 2 - (lh[1] + rh[1]) / 2);
    if (before && before.gap > 0 && gap <= 0) return before.gap < -gap ? before.frame : frame;
    before = { frame, gap };
  }
  return null;
}
