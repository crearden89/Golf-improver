import type { ReactNode } from 'react';
import { scoreMark, type ScoreMark } from '../domain/marks';

export interface CardHole {
  hole: number;
  par: number;
  strokes: number | null;
  /** The score the handicap uses, when net double bogey trimmed it. */
  adjusted?: number | null;
}

/* Pencil marks drawn around a number, in a 28 × 28 box. */
const CIRCLE = 'M14.2 3.4c6-.1 10.5 4.5 10.4 10.5-.1 6-4.8 10.6-10.7 10.6-5.9-.1-10.4-4.7-10.3-10.6.1-5.8 4.6-10.2 10.5-10.3l.9.1';
const CIRCLE_IN = 'M14.1 6.3c4.3-.1 7.6 3.3 7.5 7.6 0 4.3-3.4 7.6-7.7 7.6-4.2 0-7.4-3.4-7.4-7.6.1-4.2 3.4-7.5 7.6-7.6';
const SQUARE = 'M3.9 4.2c6.7-.4 13.3-.3 20 0 .3 6.6.3 13.2-.1 19.7-6.6.3-13.2.3-19.8 0-.3-6.6-.3-13.1-.1-19.7z';
const SQUARE_IN = 'M7 7.2c4.6-.2 9.3-.2 14 0 .2 4.6.2 9.1-.1 13.7-4.6.2-9.2.2-13.8 0-.2-4.6-.2-9.1-.1-13.7z';

/** A pencil mark centred over a number (the parent needs `relative`). */
export function Mark({ mark, size = 'h-[1.9rem] w-[1.9rem]', stretch = false }: { mark: ScoreMark; size?: string; stretch?: boolean }) {
  if (mark === 'none') return null;
  const circle = mark === 'circle' || mark === 'double-circle';
  return (
    <svg
      viewBox="0 0 28 28"
      aria-hidden
      // stretch: the circle becomes an oval to fit a wider number, keeping an even pencil line.
      preserveAspectRatio={stretch ? 'none' : undefined}
      className={`pointer-events-none absolute left-1/2 top-1/2 ${size} -translate-x-1/2 -translate-y-1/2 ${circle ? 'text-mark' : 'text-ink/75'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={circle ? CIRCLE : SQUARE} vectorEffect={stretch ? 'non-scaling-stroke' : undefined} />
      {mark === 'double-circle' && <path d={CIRCLE_IN} vectorEffect={stretch ? 'non-scaling-stroke' : undefined} />}
      {mark === 'double-square' && <path d={SQUARE_IN} vectorEffect={stretch ? 'non-scaling-stroke' : undefined} />}
    </svg>
  );
}

const MARK_WORDS: Record<ScoreMark, string> = {
  'double-circle': 'eagle or better',
  circle: 'birdie',
  none: '',
  square: 'bogey',
  'double-square': 'double bogey or worse',
};

function ScoreCell({ h }: { h: CardHole }) {
  const mark = scoreMark(h.strokes, h.par);
  return (
    <td className="relative h-10 border-l border-ink/25 p-0 text-center">
      <span className="sr-only">{[`Hole ${h.hole}: ${h.strokes ?? 'no score'}`, MARK_WORDS[mark]].filter(Boolean).join(', ')}</span>
      <span aria-hidden className="relative z-10 font-display text-lg font-semibold tabular-nums">
        {h.strokes ?? '–'}
      </span>
      <Mark mark={mark} />
    </td>
  );
}

const trimmed = (h: CardHole) => h.adjusted != null && h.strokes != null && h.adjusted < h.strokes;

/** The score the handicap uses: holes trimmed to net double bogey are written in red pencil. */
function HcpCell({ h }: { h: CardHole }) {
  const cut = trimmed(h);
  return (
    <td className="h-8 border-l border-ink/25 p-0 text-center">
      {cut ? (
        <>
          <span className="sr-only">{`Hole ${h.hole}: counts as ${h.adjusted} for the handicap`}</span>
          <span aria-hidden className="font-hand text-xl font-semibold leading-none text-mark">
            {h.adjusted}
          </span>
        </>
      ) : (
        <span className="font-display text-base tabular-nums text-pencil">{h.strokes ?? '–'}</span>
      )}
    </td>
  );
}

function Nine({ holes, total, showHcp }: { holes: CardHole[]; total: string; showHcp: boolean }) {
  const parSum = holes.reduce((a, h) => a + h.par, 0);
  const played = holes.filter((h) => h.strokes);
  const scoreSum = played.reduce((a, h) => a + (h.strokes ?? 0), 0);
  const hcpSum = played.reduce((a, h) => a + (trimmed(h) ? (h.adjusted ?? 0) : (h.strokes ?? 0)), 0);
  const row = (label: string, cells: ReactNode, sum: ReactNode, cls = '') => (
    <tr className={cls}>
      <th scope="row" className="caps w-[3.1rem] pl-1.5 text-left text-[0.75rem] text-pencil">
        {label}
      </th>
      {cells}
      <td className="w-[2.6rem] border-l-[1.5px] border-ink text-center font-display text-lg font-bold tabular-nums">{sum}</td>
    </tr>
  );
  return (
    <table className="w-full table-fixed border-collapse">
      <thead>
        <tr className="bg-ink text-paper">
          <th scope="col" className="caps w-[3.1rem] pl-1.5 text-left text-[0.75rem] font-semibold">
            Hole
          </th>
          {holes.map((h) => (
            <th key={h.hole} scope="col" className="h-7 font-display text-base font-semibold tabular-nums">
              {h.hole}
            </th>
          ))}
          <th scope="col" className="caps w-[2.6rem] text-[0.75rem] font-semibold">
            {total}
          </th>
        </tr>
      </thead>
      <tbody>
        {row(
          'Par',
          holes.map((h) => (
            <td key={h.hole} className="h-7 border-l border-ink/25 text-center font-display text-base tabular-nums text-pencil">
              {h.par}
            </td>
          )),
          parSum,
          'border-b border-ink/25',
        )}
        {row(
          'Score',
          holes.map((h) => <ScoreCell key={h.hole} h={h} />),
          played.length ? scoreSum : '–',
        )}
        {showHcp &&
          row(
            'Hcp',
            holes.map((h) => <HcpCell key={h.hole} h={h} />),
            played.length ? <span className="text-mark">{hcpSum}</span> : '–',
            'border-t border-ink/25',
          )}
      </tbody>
    </table>
  );
}

/**
 * A printed scorecard, nine holes to a row, with the usual pencil marks:
 * circle = birdie, two circles = eagle or better, square = bogey, two squares = double bogey or worse.
 * Holes that net double bogey trimmed for the handicap get a red "Hcp" row underneath.
 */
export function Scorecard({ holes, caption }: { holes: CardHole[]; caption?: string }) {
  const front = holes.filter((h) => h.hole <= 9);
  const back = holes.filter((h) => h.hole > 9);
  // A third row, in red pencil, when net double bogey trimmed any hole for the handicap.
  const showHcp = holes.some(trimmed);
  return (
    <figure className="space-y-2">
      {caption && <figcaption className="caps text-[0.8rem] text-pencil">{caption}</figcaption>}
      <div className="overflow-hidden rounded-[4px] border-[1.5px] border-ink bg-paper-light/70">
        {front.length > 0 && <Nine holes={front} total="Out" showHcp={showHcp} />}
        {front.length > 0 && back.length > 0 && <div className="h-[1.5px] bg-ink" />}
        {back.length > 0 && <Nine holes={back} total="In" showHcp={showHcp} />}
      </div>
    </figure>
  );
}
