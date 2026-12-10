/** One line saying which scores make the handicap: "The average of your best 8 of your last 20 scores." */
export function howIndexIsMade(used: number, considered: number, adjust: number): string {
  const cut = adjust < 0 ? `, less ${(-adjust).toFixed(1)}` : '';
  if (used === 1) return `Your best score of ${considered}${cut}.`;
  const of = considered >= 20 ? 'your last 20' : String(considered);
  return `The average of your best ${used} of ${of} scores${cut}.`;
}
