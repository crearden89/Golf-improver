import { Link } from 'react-router-dom';
import type { Honour } from '../domain/honours';
import { fmtShort } from '../format';
import { IconLaurel } from './icons';

/*
  The inside back cover: firsts and bests in gold on the cover green, like a clubhouse honour board.
  Gold on green is 5.7:1 and the cream notes about 5.5:1, both past the 4.5:1 floor for body text.
*/
export function HonourBoard({ honours }: { honours: Honour[] }) {
  return (
    <section className="rounded-[4px] bg-course p-1.5 text-paper">
      <div className="rounded-[2px] border border-gold/60 px-3 pb-2 pt-3">
        <h2 className="flex items-center justify-center gap-2 font-display text-2xl font-bold uppercase tracking-[0.14em] text-gold">
          <IconLaurel className="shrink-0 text-2xl" />
          Honour board
          <IconLaurel className="shrink-0 -scale-x-100 text-2xl" />
        </h2>
        {honours.length === 0 ? (
          <p className="py-3 text-center font-hand text-[1.7rem] leading-tight text-paper/90">Your first round under 100 goes here.</p>
        ) : (
          <ul className="mt-1 divide-y divide-gold/25">
            {honours.map((h) => (
              <li key={h.key}>
                <Link
                  to={h.roundId !== undefined ? `/round/${h.roundId}` : '/handicap'}
                  className="block min-h-11 py-2 active:bg-course-dark"
                >
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0">{h.title}</span>
                    <span
                      aria-hidden
                      className="leader"
                      style={{ borderBottomColor: 'color-mix(in srgb, var(--color-gold) 55%, transparent)' }}
                    />
                    <span className="shrink-0 font-display text-xl font-bold tabular-nums text-gold">{h.value}</span>
                  </span>
                  <span className="block text-sm text-paper/75">
                    {[h.date ? fmtShort(h.date) : '', h.course, h.detail?.toLowerCase() ?? ''].filter(Boolean).join(' · ')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
