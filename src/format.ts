const dateFmt = new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat('en-AU', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** "Wed 9 Dec 2026" from yyyy-mm-dd or an ISO timestamp. */
export function fmtDate(iso: string): string {
  return dateFmt.format(parse(iso));
}

const longFmt = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dayMonthYearFmt = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

/** "Sunday 13 December 2026": the player report's heading (spec 12). */
export function fmtLong(iso: string): string {
  return longFmt.format(parse(iso));
}

/** "13 December 2026" */
export function fmtDayMonthYear(iso: string): string {
  return dayMonthYearFmt.format(parse(iso));
}

/** "09/12/2026" */
export function fmtShort(iso: string): string {
  return shortFmt.format(parse(iso));
}

function parse(iso: string): Date {
  return iso.length === 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
}

/** "1 round", "3 rounds" */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function fmtNum(n: number | null, digits = 1): string {
  if (n === null || Number.isNaN(n)) return '–';
  return Number.isInteger(n) ? String(n) : n.toFixed(digits);
}

/** Keeps a number with its unit on one line ("0.3 s", "5 cm"), so a narrow column never strands the unit. */
export function keepUnit(text: string): string {
  return text.replace(/(\d) (s|cm)\b/g, '$1\u00a0$2');
}
