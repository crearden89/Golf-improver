import type { HoleEntry, Round } from './types';

export interface RoundStats {
  holesPlayed: number;
  score: number;
  par: number;
  putts: number;
  threePutts: number;
  /** Putts beyond two on each hole. */
  extraPutts: number;
  penalties: number;
  teePenaltyHoles: number;
  teeTroubleHoles: number;
  teeShots: number; // holes where a tee result applies (not par 3 'na')
  teeInPlay: number; // fairway, left or right (playable)
  fairways: number;
  gir: number;
  doubles: number;
  triplePlus: number;
  /** Strokes beyond double bogey, summed. */
  strokesBeyondDouble: number;
  chipHoles: number; // holes with at least one chip
  chipOnInOne: number; // of those, reached the green with one chip
  extraChips: number; // chips beyond one
  upDownChances: number;
  upDowns: number;
  bunkerHoles: number;
  bunkerOutFirst: number;
  extraBunkerShots: number;
}

export function isGir(h: HoleEntry): boolean {
  return h.strokes - h.putts <= h.par - 2;
}

export function roundStats(r: Round): RoundStats {
  const s: RoundStats = {
    holesPlayed: r.holes.length,
    score: 0,
    par: 0,
    putts: 0,
    threePutts: 0,
    extraPutts: 0,
    penalties: 0,
    teePenaltyHoles: 0,
    teeTroubleHoles: 0,
    teeShots: 0,
    teeInPlay: 0,
    fairways: 0,
    gir: 0,
    doubles: 0,
    triplePlus: 0,
    strokesBeyondDouble: 0,
    chipHoles: 0,
    chipOnInOne: 0,
    extraChips: 0,
    upDownChances: 0,
    upDowns: 0,
    bunkerHoles: 0,
    bunkerOutFirst: 0,
    extraBunkerShots: 0,
  };
  for (const h of r.holes) {
    s.score += h.strokes;
    s.par += h.par;
    s.putts += h.putts;
    if (h.putts >= 3) s.threePutts++;
    s.extraPutts += Math.max(0, h.putts - 2);
    s.penalties += h.penalties;
    if (h.tee !== 'na') {
      s.teeShots++;
      if (h.tee === 'penalty') s.teePenaltyHoles++;
      else if (h.tee === 'trouble') s.teeTroubleHoles++;
      else s.teeInPlay++;
      if (h.tee === 'fairway') s.fairways++;
    }
    const gir = isGir(h);
    if (gir) s.gir++;
    const over = h.strokes - h.par;
    if (over === 2) s.doubles++;
    if (over >= 3) s.triplePlus++;
    s.strokesBeyondDouble += Math.max(0, over - 2);
    if (h.chips > 0) {
      s.chipHoles++;
      if (h.chips === 1) s.chipOnInOne++;
      s.extraChips += h.chips - 1;
    }
    if (!gir && (h.chips > 0 || h.bunkerShots > 0)) {
      s.upDownChances++;
      if (h.chips + h.bunkerShots === 1 && h.putts <= 1) s.upDowns++;
    }
    if (h.bunkerShots > 0) {
      s.bunkerHoles++;
      if (h.bunkerShots === 1) s.bunkerOutFirst++;
      s.extraBunkerShots += h.bunkerShots - 1;
    }
  }
  return s;
}

/** Scale count stats to an 18-hole basis so 9-hole rounds compare fairly. */
export function per18(value: number, holesPlayed: number): number {
  if (holesPlayed === 0) return 0;
  return (value * 18) / holesPlayed;
}

export function pct(n: number, d: number): number | null {
  return d === 0 ? null : Math.round((n / d) * 100);
}

export function isFullRound(r: Round): boolean {
  return r.holes.length === 18;
}

/** Rounds sorted newest first. */
export function newestFirst(rounds: Round[]): Round[] {
  return [...rounds].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.id ?? 0) - (a.id ?? 0)));
}

/** Average a per-18 stat over recent rounds. */
export function avgPer18(rounds: Round[], pick: (s: RoundStats) => number): number | null {
  if (rounds.length === 0) return null;
  let total = 0;
  for (const r of rounds) {
    const s = roundStats(r);
    total += per18(pick(s), s.holesPlayed);
  }
  return total / rounds.length;
}

export function avgPct(rounds: Round[], num: (s: RoundStats) => number, den: (s: RoundStats) => number): number | null {
  let n = 0;
  let d = 0;
  for (const r of rounds) {
    const s = roundStats(r);
    n += num(s);
    d += den(s);
  }
  return pct(n, d);
}
