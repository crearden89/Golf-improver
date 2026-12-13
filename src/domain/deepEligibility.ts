import type { CameraAngle, SwingClip } from './types';

// Kept apart from deepMetrics, so the swing page can ask for a height without loading the measuring.

/** spec "User flow" 1: the golfer's height, typed in whole centimetres from 120 to 220; null otherwise. */
export function parseHeightCm(text: string): number | null {
  const t = text.trim();
  if (!/^\d{3}$/.test(t)) return null;
  const cm = Number(t);
  return cm >= 120 && cm <= 220 ? cm : null;
}

/** What the Deep analysis card needs to know about the clip and the golfer. */
export interface DeepEligibilityInput {
  kind: SwingClip['kind'];
  angle: CameraAngle;
  slowMotion: boolean;
  heightCm: number | undefined;
}

/**
 * Why the Deep analysis button is switched off, or null when it can run
 * (spec "User flow" 1: a video, down-the-line, "Filmed in slow motion?" No, and a height).
 * The clip's own problems come first, because no height fixes them; the height comes
 * last, because the card asks for it right there.
 */
export function whyNoDeepAnalysis(input: DeepEligibilityInput): string | null {
  // Spec "Scope": photos are out. The spec gives no words, so these match the face-on line.
  if (input.kind !== 'video') return 'Deep analysis needs a video, not a photo.';
  // Spec "Errors": face-on clip.
  if (input.angle !== 'downTheLine') return 'Deep analysis needs a down-the-line clip (camera behind you).';
  // Spec 5.5: browsers can't read the slow-motion flag, so the golfer tells us.
  if (input.slowMotion) return 'Deep analysis needs normal speed.';
  if (input.heightCm === undefined) return 'Add your height first.';
  return null;
}
