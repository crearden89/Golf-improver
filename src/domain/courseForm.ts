import { validStrokeIndex } from './handicapData';

const HOLES = Array.from({ length: 18 }, (_, i) => i + 1);

/** Pars for a new course until they're changed (par 72). */
export const DEFAULT_PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5];

/** Holes in stroke-index order (hardest first), from a course's stroke index; empty when it has none. */
export function orderFromSi(si?: number[]): number[] {
  return validStrokeIndex(si) ? [...HOLES].sort((a, b) => si[a - 1] - si[b - 1]) : [];
}

/** Each hole's stroke index from the order the holes were tapped; undefined until all 18 are tapped. */
export function siFromOrder(order: number[]): number[] | undefined {
  if (order.length !== 18) return undefined;
  const si = HOLES.map((h) => order.indexOf(h) + 1);
  return validStrokeIndex(si) ? si : undefined;
}

export interface ParsedRatings {
  scratch?: number;
  slope?: number;
  errors: { scratch?: string; slope?: string };
}

/** Reads the Scratch Rating (one decimal place, point or comma) and the Slope Rating (whole, 55 to 155). Blank is allowed. */
export function parseRatings(scratchText: string, slopeText: string): ParsedRatings {
  const out: ParsedRatings = { errors: {} };
  const sc = scratchText.trim().replace(',', '.');
  if (sc !== '') {
    const v = Number(sc);
    if (/^\d{2}(\.\d)?$/.test(sc) && v >= 50 && v <= 90) out.scratch = v;
    else out.errors.scratch = 'Scratch Rating is a number like 70.5.';
  }
  const sl = slopeText.trim();
  if (sl !== '') {
    const v = Number(sl);
    if (/^\d{2,3}$/.test(sl) && v >= 55 && v <= 155) out.slope = v;
    else out.errors.slope = 'Slope Rating is a whole number from 55 to 155.';
  }
  return out;
}
