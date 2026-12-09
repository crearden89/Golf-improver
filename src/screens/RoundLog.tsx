import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting, setSetting } from '../db/db';
import { saveRound, todayIso } from '../db/actions';
import type { Course, HoleEntry, Round, TeeResult } from '../domain/types';
import { roundStats } from '../domain/stats';
import { Button, Card, Field, H2, Page, Segmented, Stepper, inputClass } from '../components/ui';
import { fmtShort } from '../format';

const DRAFT_KEY = 'roundDraft';
const DEFAULT_PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5];

interface Draft {
  stage: 'setup' | 'holes' | 'review';
  date: string;
  courseId?: number;
  courseName: string;
  pars: number[];
  nine: 'front' | 'back' | 'all';
  holes: HoleEntry[];
  current: number;
  notes?: string;
}

function newHole(n: number, par: number): HoleEntry {
  return { hole: n, par, strokes: par + 1, putts: 2, tee: par === 3 ? 'na' : 'fairway', penalties: 0, chips: 1, bunkerShots: 0 };
}

function holeNumbers(nine: Draft['nine']): number[] {
  if (nine === 'front') return [1, 2, 3, 4, 5, 6, 7, 8, 9];
  if (nine === 'back') return [10, 11, 12, 13, 14, 15, 16, 17, 18];
  return Array.from({ length: 18 }, (_, i) => i + 1);
}

export default function RoundLog() {
  const navigate = useNavigate();
  const courses = useLiveQuery(() => db.courses.orderBy('name').toArray(), []);
  const rounds = useLiveQuery(() => db.rounds.orderBy('date').reverse().limit(10).toArray(), []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSetting(DRAFT_KEY).then((v) => {
      if (v) setDraft(JSON.parse(v));
      setLoaded(true);
    });
  }, []);
  useEffect(() => {
    if (loaded) void setSetting(DRAFT_KEY, draft ? JSON.stringify(draft) : '');
  }, [draft, loaded]);

  if (!loaded || !courses) return null;

  if (!draft) {
    return (
      <Page title="Rounds">
        <Button
          className="w-full"
          onClick={() =>
            setDraft({
              stage: 'setup',
              date: todayIso(),
              courseId: courses[0]?.id,
              courseName: courses[0]?.name ?? '',
              pars: courses[0]?.pars ?? DEFAULT_PARS,
              nine: 'all',
              holes: [],
              current: 0,
            })
          }
        >
          Start logging a round
        </Button>
        <p className="text-sm text-stone-600">
          About 10 seconds per hole. Log as you play, or straight after. Your progress is saved if you close the app.
        </p>
        <Card>
          <H2>Recent rounds</H2>
          {rounds && rounds.length > 0 ? (
            <ul className="divide-y divide-stone-100">
              {rounds.map((r) => {
                const s = roundStats(r);
                return (
                  <li key={r.id}>
                    <Link to={`/round/${r.id}`} className="flex items-center justify-between py-3">
                      <span>
                        <span className="block font-semibold">{r.courseName}</span>
                        <span className="text-sm text-stone-600">
                          {fmtShort(r.date)} · {s.holesPlayed} holes
                        </span>
                      </span>
                      <span className="text-2xl font-bold tabular-nums">{s.score}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-stone-500">No rounds yet.</p>
          )}
        </Card>
      </Page>
    );
  }

  const update = (p: Partial<Draft>) => setDraft({ ...draft, ...p });

  if (draft.stage === 'setup') {
    const selected: Course | undefined = courses.find((c) => c.id === draft.courseId);
    return (
      <Page title="New round">
        <Card>
          <Field label="Date">
            <input type="date" className={inputClass} value={draft.date} onChange={(e) => update({ date: e.target.value })} />
          </Field>
          <Field label="Course">
            <select
              className={inputClass}
              value={draft.courseId ?? 'new'}
              onChange={(e) => {
                const c = courses.find((x) => x.id === Number(e.target.value));
                update(c ? { courseId: c.id, courseName: c.name, pars: c.pars } : { courseId: undefined, courseName: '', pars: DEFAULT_PARS });
              }}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="new">+ New course</option>
            </select>
          </Field>
          {!selected && (
            <Field label="Course name">
              <input className={inputClass} value={draft.courseName} onChange={(e) => update({ courseName: e.target.value })} placeholder="e.g. Albert Park" autoCapitalize="words" autoCorrect="off" autoComplete="off" spellCheck={false} />
            </Field>
          )}
          <Segmented
            label="Holes"
            value={draft.nine}
            onChange={(v) => update({ nine: v })}
            options={[
              { value: 'all', label: '18 holes' },
              { value: 'front', label: 'Front 9' },
              { value: 'back', label: 'Back 9' },
            ]}
          />
        </Card>
        <Card>
          <H2>Pars</H2>
          <p className="mb-2 text-sm text-stone-600">Tap a hole to cycle 3 → 4 → 5. Total par {draft.pars.reduce((a, b) => a + b, 0)}.</p>
          <div className="grid grid-cols-6 gap-2">
            {draft.pars.map((p, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Hole ${i + 1}, par ${p}`}
                className="flex min-h-12 flex-col items-center justify-center rounded-lg bg-stone-100 active:bg-stone-200"
                onClick={() => update({ pars: draft.pars.map((x, j) => (j === i ? (x === 5 ? 3 : x + 1) : x)) })}
              >
                <span className="text-[10px] text-stone-500">{i + 1}</span>
                <span className="font-bold">{p}</span>
              </button>
            ))}
          </div>
        </Card>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button
            className="flex-1"
            disabled={!draft.courseName.trim()}
            onClick={async () => {
              let courseId = draft.courseId;
              if (courseId) await db.courses.update(courseId, { pars: draft.pars });
              else courseId = (await db.courses.add({ name: draft.courseName.trim(), pars: draft.pars })) as number;
              const nums = holeNumbers(draft.nine);
              update({
                stage: 'holes',
                courseId,
                courseName: draft.courseName.trim(),
                holes: nums.map((n) => newHole(n, draft.pars[n - 1])),
                current: 0,
              });
            }}
          >
            Start
          </Button>
        </div>
      </Page>
    );
  }

  if (draft.stage === 'holes') {
    const h = draft.holes[draft.current];
    const setHole = (p: Partial<HoleEntry>) => {
      const next = { ...h, ...p };
      if (p.tee === 'penalty' && h.penalties === 0) next.penalties = 1;
      update({ holes: draft.holes.map((x, i) => (i === draft.current ? next : x)) });
    };
    const minStrokes = h.putts + h.chips + h.bunkerShots + h.penalties + (h.putts + h.chips + h.bunkerShots > 0 ? 1 : 0);
    const last = draft.current === draft.holes.length - 1;
    const running = draft.holes.slice(0, draft.current + 1).reduce((t, x) => t + x.strokes - x.par, 0);
    return (
      <Page title={`Hole ${h.hole}`} action={<span className="text-lg font-semibold text-stone-600">Par {h.par}</span>}>
        <p className="-mt-2 text-sm text-stone-600">
          {draft.current + 1} of {draft.holes.length} · {draft.courseName} · {running >= 0 ? '+' : ''}
          {running} so far
        </p>
        <Card>
          <Stepper label="Strokes" value={h.strokes} min={1} max={15} onChange={(v) => setHole({ strokes: v })} />
          <Stepper label="Putts" value={h.putts} max={6} onChange={(v) => setHole({ putts: v })} />
          {h.strokes < minStrokes && (
            <p role="alert" className="text-sm text-amber-700">
              That’s fewer strokes than the putts, chips and penalties add up to. Check the numbers.
            </p>
          )}
        </Card>
        {h.par !== 3 && (
          <Card>
            <Segmented<TeeResult>
              label="Tee shot finished"
              value={h.tee}
              onChange={(v) => setHole({ tee: v })}
              options={[
                { value: 'fairway', label: 'Fairway' },
                { value: 'left', label: '← Left' },
                { value: 'right', label: 'Right →' },
                { value: 'trouble', label: 'Trouble' },
                { value: 'penalty', label: 'Penalty' },
              ]}
            />
            <p className="mt-1 text-xs text-stone-500">Left/Right = missed the fairway but playable. Trouble = blocked or had to chip out. Left and right as you look down the fairway.</p>
          </Card>
        )}
        <Card>
          <Stepper label="Penalty strokes" value={h.penalties} max={6} onChange={(v) => setHole({ penalties: v })} />
          <Stepper label="Chips/pitches (inside 30 m)" value={h.chips} max={6} onChange={(v) => setHole({ chips: v })} />
          <Stepper label="Greenside bunker shots" value={h.bunkerShots} max={6} onChange={(v) => setHole({ bunkerShots: v })} />
        </Card>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            onClick={() => (draft.current === 0 ? update({ stage: 'setup' }) : update({ current: draft.current - 1 }))}
          >
            ← {draft.current === 0 ? 'Setup' : `Hole ${draft.holes[draft.current - 1].hole}`}
          </Button>
          <Button onClick={() => (last ? update({ stage: 'review' }) : update({ current: draft.current + 1 }))}>
            {last ? 'Finish' : `Hole ${draft.holes[draft.current + 1].hole} →`}
          </Button>
        </div>
      </Page>
    );
  }

  // review
  const round: Round = { date: draft.date, courseId: draft.courseId, courseName: draft.courseName, holes: draft.holes };
  const s = roundStats(round);
  return (
    <Page title="Check and save">
      <Card>
        <p className="text-stone-600">
          {draft.courseName} · {fmtShort(draft.date)} · {s.holesPlayed} holes
        </p>
        <p className="text-5xl font-bold tabular-nums">{s.score}</p>
        <p className="text-stone-600">
          {s.score - s.par >= 0 ? '+' : ''}
          {s.score - s.par} · {s.putts} putts · {s.penalties} penalties · {s.threePutts} three-putts
        </p>
      </Card>
      <Card>
        <H2>Holes</H2>
        <div className="grid grid-cols-9 gap-1 text-center text-sm">
          {draft.holes.map((h, i) => (
            <button
              key={h.hole}
              type="button"
              onClick={() => update({ stage: 'holes', current: i })}
              className={`min-h-11 rounded-md py-1 ${h.strokes - h.par >= 3 ? 'bg-red-100' : h.strokes - h.par <= 0 ? 'bg-fairway-100' : 'bg-stone-100'}`}
              aria-label={`Hole ${h.hole}: ${h.strokes}. Tap to edit.`}
            >
              <span className="block text-[10px] text-stone-500">{h.hole}</span>
              <span className="font-bold">{h.strokes}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-500">Tap a hole to fix it.</p>
      </Card>
      <Field label="Notes (optional)">
        <textarea className={inputClass} rows={2} value={draft.notes ?? ''} onChange={(e) => update({ notes: e.target.value })} />
      </Field>
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => update({ stage: 'holes', current: draft.holes.length - 1 })}>
          Back
        </Button>
        <Button
          className="flex-1"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            const { id, promotedTo } = await saveRound({ ...round, notes: draft.notes });
            setDraft(null);
            await setSetting(DRAFT_KEY, '');
            navigate(`/round/${id}${promotedTo ? `?promoted=${promotedTo}` : ''}`);
          }}
        >
          {saving ? 'Saving…' : 'Save round'}
        </Button>
      </div>
      <Button variant="danger" className="w-full" onClick={() => confirm('Throw away this round?') && setDraft(null)}>
        Discard round
      </Button>
    </Page>
  );
}
