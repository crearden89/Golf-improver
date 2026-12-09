/** Evenly spaced frame times (seconds) across [start, end], centred in each slice. */
export function evenFrameTimes(start: number, end: number, count: number): number[] {
  const s = Math.max(0, start);
  const e = Math.max(s, end);
  if (count <= 0) return [];
  if (e === s) return [s];
  const step = (e - s) / count;
  return Array.from({ length: count }, (_, i) => round3(s + step * (i + 0.5)));
}

/** Scale (w, h) so the longest side is at most maxSide. */
export function fitWithin(w: number, h: number, maxSide: number): { width: number; height: number } {
  const long = Math.max(w, h);
  if (long <= maxSide) return { width: Math.round(w), height: Math.round(h) };
  const k = maxSide / long;
  return { width: Math.round(w * k), height: Math.round(h * k) };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
