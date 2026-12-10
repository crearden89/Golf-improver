import type { BagClub } from './types';

/** The rules allow 14 clubs in the bag. */
export const MAX_CLUBS = 14;

const club = (id: string, name: string): BagClub => ({ id, name, carry: null });

/** A standard set to start from: carries are blank until you know them. */
export const DEFAULT_BAG: BagClub[] = [
  club('driver', 'Driver'),
  club('3w', '3-wood'),
  club('5w', '5-wood'),
  club('4h', '4-hybrid'),
  club('5i', '5-iron'),
  club('6i', '6-iron'),
  club('7i', '7-iron'),
  club('8i', '8-iron'),
  club('9i', '9-iron'),
  club('pw', 'Pitching wedge'),
  club('gw', 'Gap wedge'),
  club('sw', 'Sand wedge'),
  club('putter', 'Putter'),
];

const isPutter = (c: BagClub) => /putter/i.test(c.name);

export interface ClubPick {
  club: BagClub;
  /** True when even the longest carry doesn't reach. */
  short: boolean;
}

/**
 * The club for a shot of this many metres: the shortest club whose average carry reaches the flag.
 * Past the longest carry, the longest club, marked short. Never the putter. Nothing when no carries are saved.
 */
export function clubFor(metres: number, bag: BagClub[]): ClubPick | null {
  if (!(metres > 0)) return null;
  const known = bag.filter((c) => c.carry !== null && !isPutter(c)).sort((a, b) => a.carry! - b.carry!);
  if (known.length === 0) return null;
  const reaches = known.find((c) => c.carry! >= metres);
  return reaches ? { club: reaches, short: false } : { club: known[known.length - 1], short: true };
}

/** Reads a typed carry: whole metres from 10 to 350. A blank means not known yet. */
export function parseCarry(text: string): { carry: number | null } | { error: string } {
  const t = text.trim();
  if (t === '') return { carry: null };
  const v = Number(t);
  if (/^\d{2,3}$/.test(t) && v >= 10 && v <= 350) return { carry: v };
  return { error: 'Whole metres, from 10 to 350.' };
}

/** One line of the bag form: the carry as typed. */
export interface BagRow {
  id: string;
  name: string;
  carry: string;
}

export function bagRows(bag: BagClub[]): BagRow[] {
  return bag.map((c) => ({ id: c.id, name: c.name, carry: c.carry === null ? '' : String(c.carry) }));
}

/** Reads the form back. A row with no name and no carry is skipped (a club just added); anything else wrong is an error for that row. */
export function readBagRows(rows: BagRow[]): { bag: BagClub[]; errors: Record<string, string> } {
  const bag: BagClub[] = [];
  const errors: Record<string, string> = {};
  for (const r of rows) {
    const name = r.name.trim();
    if (name === '' && r.carry.trim() === '') continue;
    const read = parseCarry(r.carry);
    if ('error' in read) errors[r.id] = read.error;
    else if (name === '') errors[r.id] = 'Give this club a name.';
    else bag.push({ id: r.id, name, carry: read.carry });
  }
  return { bag, errors };
}
