import { useState } from 'react';
import { db } from '../db/db';
import type { Course } from '../domain/types';
import { DEFAULT_PARS, orderFromSi, parseRatings, siFromOrder } from '../domain/courseForm';
import { Button, Card, Field, H2, inputClass } from './ui';

const HOLES = Array.from({ length: 18 }, (_, i) => i + 1);
const TEXT_INPUT = { autoComplete: 'off', autoCorrect: 'off', spellCheck: false } as const;

/**
 * A course's details for the handicap: tees, Scratch Rating, Slope Rating and stroke index, plus its pars.
 * The stroke index is set by tapping the holes from hardest to easiest, so there's nothing to type.
 */
export function CourseDetails({ course, onSaved, onCancel }: { course?: Course; onSaved: (id: number) => void; onCancel: () => void }) {
  const [name, setName] = useState(course?.name ?? '');
  const [tees, setTees] = useState(course?.tees ?? '');
  const [scratch, setScratch] = useState(course?.scratchRating !== undefined ? course.scratchRating.toFixed(1) : '');
  const [slope, setSlope] = useState(course?.slopeRating !== undefined ? String(course.slopeRating) : '');
  const [pars, setPars] = useState<number[]>(course?.pars ?? DEFAULT_PARS);
  const [order, setOrder] = useState<number[]>(() => orderFromSi(course?.strokeIndex));
  const [saving, setSaving] = useState(false);

  const parsed = parseRatings(scratch, slope);
  const partSet = order.length > 0 && order.length < 18;
  const onlyOne = (parsed.scratch === undefined) !== (parsed.slope === undefined);
  const canSave = name.trim() !== '' && !parsed.errors.scratch && !parsed.errors.slope && !partSet && !saving;

  const save = async () => {
    setSaving(true);
    const changes: Omit<Course, 'id'> = {
      name: name.trim(),
      pars,
      tees: tees.trim() || undefined,
      scratchRating: parsed.scratch,
      slopeRating: parsed.slope,
      strokeIndex: siFromOrder(order),
    };
    let id = course?.id;
    // Dexie removes a property that's set to undefined, so cleared ratings are cleared.
    if (id !== undefined) await db.courses.update(id, changes);
    else id = (await db.courses.add(changes)) as number;
    onSaved(id);
  };

  return (
    <>
      <Card tone="box">
        <Field label="Course name">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="words" {...TEXT_INPUT} />
        </Field>
        <Field label="Tees (optional)" hint="The tees these ratings are for, e.g. Blue.">
          <input className={inputClass} value={tees} onChange={(e) => setTees(e.target.value)} autoCapitalize="words" {...TEXT_INPUT} />
        </Field>
      </Card>

      <Card>
        <H2>Ratings</H2>
        <p className="text-sm text-pencil">From the scorecard or the club’s website, for the tees you play. The handicap needs both.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Scratch Rating">
            <input
              className={`${inputClass} font-display text-2xl`}
              inputMode="decimal"
              placeholder="e.g. 70.5"
              value={scratch}
              onChange={(e) => setScratch(e.target.value.replace(/[^\d.,]/g, '').slice(0, 5))}
              aria-invalid={!!parsed.errors.scratch}
              autoCapitalize="off"
              {...TEXT_INPUT}
            />
          </Field>
          <Field label="Slope Rating">
            <input
              className={`${inputClass} font-display text-2xl`}
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="e.g. 126"
              value={slope}
              onChange={(e) => setSlope(e.target.value.replace(/\D/g, '').slice(0, 3))}
              aria-invalid={!!parsed.errors.slope}
              autoCapitalize="off"
              {...TEXT_INPUT}
            />
          </Field>
        </div>
        {(parsed.errors.scratch || parsed.errors.slope) && (
          <p role="alert" className="text-sm text-mark">
            {[parsed.errors.scratch, parsed.errors.slope].filter(Boolean).join(' ')}
          </p>
        )}
        {onlyOne && !parsed.errors.scratch && !parsed.errors.slope && <p className="text-sm text-pencil">Add the other rating too, and this course’s scores will count.</p>}
      </Card>

      <Card>
        <H2>Stroke index</H2>
        <p className="text-sm text-pencil">
          Tap the holes from hardest (index 1) to easiest (index 18). The card calls it Index, S/I or Stroke. It decides where your handicap shots fall.
        </p>
        <p aria-live="polite" className="caps mt-2 text-[0.85rem]">
          {order.length === 18 ? 'All 18 set' : `Next: tap the hole with index ${order.length + 1}`}
        </p>
        <div className="mt-1 grid grid-cols-6 gap-1.5">
          {HOLES.map((h) => {
            const si = order.indexOf(h) + 1;
            return (
              <button
                key={h}
                type="button"
                aria-label={si ? `Hole ${h}: index ${si}` : `Hole ${h}: make it index ${order.length + 1}`}
                aria-disabled={si > 0}
                onClick={() => si === 0 && setOrder([...order, h])}
                className={`flex min-h-14 flex-col items-center justify-center rounded-[4px] border-[1.5px] ${
                  si ? 'border-ink bg-ink text-paper' : 'border-rule-strong bg-paper-light/70 text-ink active:bg-paper-deep'
                }`}
              >
                <span className="caps text-[0.7rem] opacity-80">Hole {h}</span>
                <span className="font-display text-xl font-bold leading-none">{si || '·'}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={order.length === 0} onClick={() => setOrder(order.slice(0, -1))}>
            Undo
          </Button>
          <Button variant="secondary" disabled={order.length === 0} onClick={() => setOrder([])}>
            Start again
          </Button>
        </div>
        {partSet && <p className="mt-1 text-sm text-mark">Finish all 18 holes, or start again, to save.</p>}
      </Card>

      <Card>
        <H2>Pars</H2>
        <p className="text-sm text-pencil">Tap a hole to change it: 3, 4, 5. Total par {pars.reduce((a, b) => a + b, 0)}.</p>
        <div className="mt-1 grid grid-cols-6 gap-1.5">
          {pars.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Hole ${i + 1}, par ${p}`}
              onClick={() => setPars(pars.map((x, j) => (j === i ? (x === 5 ? 3 : x + 1) : x)))}
              className="flex min-h-14 flex-col items-center justify-center rounded-[4px] border-[1.5px] border-rule-strong bg-paper-light/70 active:bg-paper-deep"
            >
              <span className="caps text-[0.7rem] text-pencil">Hole {i + 1}</span>
              <span className="font-display text-xl font-bold leading-none">{p}</span>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={!canSave} onClick={save}>
          {saving ? 'Saving…' : 'Save course'}
        </Button>
      </div>
    </>
  );
}
