/** How a score is marked on a scorecard. */
export type ScoreMark = 'double-circle' | 'circle' | 'none' | 'square' | 'double-square';

/** Eagle or better: two circles. Birdie: a circle. Bogey: a square. Double bogey or worse: two squares. */
export function scoreMark(strokes: number | null, par: number): ScoreMark {
  if (!strokes) return 'none';
  const d = strokes - par;
  if (d <= -2) return 'double-circle';
  if (d === -1) return 'circle';
  if (d === 0) return 'none';
  return d === 1 ? 'square' : 'double-square';
}
