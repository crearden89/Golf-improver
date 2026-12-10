import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { DEFAULT_BAG, clubFor } from '../domain/bag';
import { Field, Highlight, inputClass } from './ui';
import { IconCross } from './icons';

/** The bag, opened on the hole page: type the metres to the flag and it picks the club. */
export function BagPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const profile = useLiveQuery(() => db.profile.get('me'));
  const [metres, setMetres] = useState('');
  if (!profile) return null;
  const bag = profile.bag ?? DEFAULT_BAG;
  const known = bag.filter((c) => c.carry !== null).sort((a, b) => b.carry! - a.carry!);
  const typed = metres.trim();
  const pick = /^\d{1,3}$/.test(typed) ? clubFor(Number(typed), bag) : null;

  return (
    <section id={id} aria-label="Your bag" className="rounded-[4px] border-2 border-ink bg-paper-light/80 px-3 pb-3 pt-1">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-bold uppercase tracking-wide">Your bag</h2>
        <button
          type="button"
          aria-label="Close the bag"
          onClick={onClose}
          className="-mr-2 flex h-11 w-11 items-center justify-center rounded-[4px] text-xl text-pencil active:bg-paper-deep"
        >
          <IconCross />
        </button>
      </div>
      {known.length === 0 ? (
        <p>
          No carries saved yet.{' '}
          <Link to="/bag" className="py-3.5 font-semibold text-course underline underline-offset-2">
            Add them in Your bag
          </Link>{' '}
          and this picks the club for you.
        </p>
      ) : (
        <>
          <Field label="Metres to the flag">
            <input
              className={inputClass}
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              autoFocus
              value={metres}
              onChange={(e) => setMetres(e.target.value)}
              placeholder="e.g. 130"
            />
          </Field>
          <div aria-live="polite" className="min-h-[3.25rem]">
            {pick &&
              (pick.short ? (
                <p className="leading-snug">
                  <span className="font-display text-2xl font-bold uppercase leading-tight">Out of reach in one</span>
                  <span className="block text-pencil">
                    Your longest carry is the {pick.club.name}, {pick.club.carry} m.
                  </span>
                </p>
              ) : (
                <p className="leading-snug">
                  <span className="font-display text-3xl font-bold uppercase leading-tight">
                    <Highlight>{pick.club.name}</Highlight>
                  </span>
                  <span className="block text-pencil">Carries {pick.club.carry} m</span>
                </p>
              ))}
          </div>
          <ul className="mt-1 columns-2 gap-4 text-sm">
            {known.map((c) => (
              <li key={c.id} className={`flex break-inside-avoid justify-between gap-2 py-0.5 ${pick?.club.id === c.id ? 'font-bold' : ''}`}>
                <span className="truncate">{c.name}</span>
                <span className="shrink-0 font-display text-base tabular-nums">{c.carry} m</span>
              </li>
            ))}
          </ul>
          <Link to="/bag" className="mt-1 inline-flex min-h-11 items-center text-sm text-course underline underline-offset-4">
            Change your carries
          </Link>
        </>
      )}
    </section>
  );
}
