import type { Handedness } from './types';

/**
 * Directions for a golfer. For a left-hander the lead side is the right side,
 * a slice curves left and a hook curves right (mirror of right-handed instruction).
 */
export function sides(h: Handedness) {
  const lefty = h === 'left';
  return {
    leadSide: lefty ? 'right' : 'left',
    trailSide: lefty ? 'left' : 'right',
    sliceSide: lefty ? 'left' : 'right',
    hookSide: lefty ? 'right' : 'left',
  } as const;
}

/** Replace {leadSide} {trailSide} {sliceSide} {hookSide} tokens. */
export function renderText(text: string, h: Handedness): string {
  const s = sides(h);
  return text.replace(/\{(leadSide|trailSide|sliceSide|hookSide)\}/g, (_, k: keyof typeof s) => s[k]);
}

/** Name the shot shape from where it started and how it curved. */
export function describeFlight(
  h: Handedness,
  start: 'left' | 'straight' | 'right' | 'unsure',
  curve: 'left' | 'straight' | 'right' | 'unsure',
): string {
  if (start === 'unsure' && curve === 'unsure') return 'Ball flight not recorded';
  const s = sides(h);
  const curveName =
    curve === 'straight' ? 'no curve' : curve === 'unsure' ? 'curve unknown' : curve === s.sliceSide ? 'slice/fade curve' : 'hook/draw curve';
  const startName =
    start === 'straight'
      ? 'started on target'
      : start === 'unsure'
        ? 'start direction unknown'
        : start === s.sliceSide
          ? 'started on the push side'
          : 'started on the pull side';
  return `Started ${start}, curved ${curve} (${startName}, ${curveName})`;
}
