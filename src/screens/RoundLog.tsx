import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting, setSetting } from '../db/db';
import { saveRound, todayIso } from '../db/actions';
import type { Course, HoleEntry, Round, TeeResult } from '../domain/types';
import { roundStats } from '../domain/stats';
import { DEFAULT_PARS } from '../domain/courseForm';
import { Button, Card, Field, H2, Label, Leader, Page, Segmented, Stepper, inputClass } from '../components/ui';
import { HoleSketch } from '../components/HoleSketch';
import { IconArrowLeft, IconArrowRight, IconBag, IconChevronRight } from '../components/icons';
import { BagPanel } from '../components/BagPanel';
import { Mark } from '../components/Scorecard';
import { scoreMark } from '../domain/marks';
import { isRated, validStrokeIndex } from '../domain/handicapData';
import { fmtShort, plural } from '../format';

const DRAFT_KEY = 'roundDraft';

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
  const [bagOpen, setBagOpen] = useState(false);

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
        <p className="text-sm text-pencil">
          About 10 seconds per hole. Log as you play, or straight after. Your progress is saved if you close the app.
        </p>
        <Card>
          <H2>Recent rounds</H2>
          {rounds && rounds.length > 0 ? (
            <ul className="divide-y divide-ink/15">
              {rounds.map((r) => {
                const s = roundStats(r);
                return (
                  <li key={r.id}>
                    <Link to={`/round/${r.id}`} className="flex min-h-14 items-center justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className="block truncate font-bold">{r.courseName}</span>
                        <span className="text-sm text-pencil">
                          {fmtShort(r.date)} · {plural(s.holesPlayed, 'hole')}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <span className="font-display text-3xl font-bold tabular-nums">{s.score}</span>
                        <IconChevronRight className="text-xl text-pencil" />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-pencil">No rounds yet.</p>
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
        <Card tone="box">
          <Field label="Date">
            <input type="date" className={inputClass} value={draft.date} onChange={(e) => update({ date: e.target.value })} />
          </Field>
          <Field
            label="Course"
            hint={
              selected && !isRated(selected)
                ? 'No Scratch or Slope Rating saved for this course yet, so the round won’t count for your handicap until you add them in Courses.'
                : undefined
            }
          >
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
              <option value="new">A new course</option>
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
          <p className="mb-2 text-sm text-pencil">
            Tap a hole to change its par: 3, then 4, then 5, then back to 3. Total par {draft.pars.reduce((a, b) => a + b, 0)}.
          </p>
          <div className="grid grid-cols-6 gap-1.5">
            {draft.pars.map((p, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Hole ${i + 1}, par ${p}`}
                className="flex min-h-14 flex-col items-center justify-center rounded-[4px] border-[1.5px] border-rule-strong bg-paper-light/70 active:bg-paper-deep"
                onClick={() => update({ pars: draft.pars.map((x, j) => (j === i ? (x === 5 ? 3 : x + 1) : x)) })}
              >
                <span className="caps text-[0.7rem] text-pencil">Hole {i + 1}</span>
                <span className="font-display text-xl font-bold leading-none">{p}</span>
              </button>
            ))}
          </div>
        </Card>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button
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
    const course = courses.find((c) => c.id === draft.courseId);
    const si = course && validStrokeIndex(course.strokeIndex) ? course.strokeIndex[h.hole - 1] : null;
    return (
      <Page
        title={`Hole ${h.hole}`}
        action={
          <span className="caps mb-1 text-[0.85rem] text-pencil">
            {draft.current + 1} of {draft.holes.length}
          </span>
        }
      >
        {/* The page of the yardage book for this hole: a sketch, with par and index in the corner. */}
        <div className="flex gap-3">
          <HoleSketch par={h.par} hole={h.hole} className="h-44 w-[6.6rem] shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="rounded-[4px] border-[1.5px] border-ink bg-paper-light/70 px-3 py-1">
              <Leader label={<span className="caps text-[0.85rem]">Par</span>} value={<span className="text-3xl">{h.par}</span>} />
              <Leader
                label={<span className="caps text-[0.85rem]">Index</span>}
                value={<span className="text-3xl">{si ?? '–'}</span>}
                className="border-t border-ink/20"
              />
            </div>
            <p className="truncate text-sm text-pencil">{draft.courseName}</p>
            <div className="flex items-center justify-between gap-2">
              <p className="font-hand text-3xl leading-none text-pencil">{running === 0 ? 'Level so far' : `${running > 0 ? '+' : ''}${running} so far`}</p>
              <button
                type="button"
                aria-expanded={bagOpen}
                aria-controls="bag-panel"
                onClick={() => setBagOpen(!bagOpen)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[4px] border-[1.5px] px-2.5 font-display text-base font-semibold uppercase tracking-wide ${
                  bagOpen ? 'border-ink bg-ink text-paper' : 'border-ink bg-paper-light/70 text-ink active:bg-paper-deep'
                }`}
              >
                <IconBag className="text-xl" /> Bag
              </button>
            </div>
          </div>
        </div>
        {bagOpen && <BagPanel id="bag-panel" onClose={() => setBagOpen(false)} />}
        <Card>
          <Stepper label="Strokes" size="lg" value={h.strokes} min={1} max={15} onChange={(v) => setHole({ strokes: v })} />
          <Stepper label="Putts" value={h.putts} max={6} onChange={(v) => setHole({ putts: v })} />
          {h.strokes < minStrokes && (
            <p role="alert" className="text-sm text-mark">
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
                {
                  value: 'left',
                  label: (
                    <>
                      <IconArrowLeft className="text-xl" /> Left
                    </>
                  ),
                },
                {
                  value: 'right',
                  label: (
                    <>
                      Right <IconArrowRight className="text-xl" />
                    </>
                  ),
                },
                { value: 'trouble', label: 'Trouble' },
                { value: 'penalty', label: 'Penalty' },
              ]}
            />
            <p className="mt-1 text-sm text-pencil">
              Left or right: missed the fairway but playable. Trouble: blocked, or had to chip out. Left and right as you look down the fairway.
            </p>
          </Card>
        )}
        <Card>
          <Stepper label="Penalty strokes" value={h.penalties} max={6} onChange={(v) => setHole({ penalties: v })} />
          <Stepper label="Chips and pitches (inside 30 m)" value={h.chips} max={6} onChange={(v) => setHole({ chips: v })} />
          <Stepper label="Greenside bunker shots" value={h.bunkerShots} max={6} onChange={(v) => setHole({ bunkerShots: v })} />
        </Card>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => (draft.current === 0 ? update({ stage: 'setup' }) : update({ current: draft.current - 1 }))}>
            <IconArrowLeft className="shrink-0 text-xl" />
            {draft.current === 0 ? 'Setup' : `Hole ${draft.holes[draft.current - 1].hole}`}
          </Button>
          <Button onClick={() => (last ? update({ stage: 'review' }) : update({ current: draft.current + 1 }))}>
            {last ? 'Finish' : `Hole ${draft.holes[draft.current + 1].hole}`}
            {!last && <IconArrowRight className="shrink-0 text-xl" />}
          </Button>
        </div>
      </Page>
    );
  }

  // review
  const round: Round = { date: draft.date, courseId: draft.courseId, courseName: draft.courseName, holes: draft.holes };
  const s = roundStats(round);
  const toPar = s.score - s.par;
  const sumOf = (from: number, to: number) => draft.holes.filter((h) => h.hole >= from && h.hole <= to).reduce((t, h) => t + h.strokes, 0);
  return (
    <Page title="Check and save">
      <Card tone="box">
        <Label>
          {draft.courseName} · {fmtShort(draft.date)} · {plural(s.holesPlayed, 'hole')}
        </Label>
        <div className="flex items-end gap-3">
          <p data-testid="round-total" className="font-display text-[5.5rem] font-bold leading-[0.85] tracking-tight">
            {s.score}
          </p>
          <p className="pb-1.5 font-display text-2xl font-semibold text-pencil">
            {toPar === 0 ? 'Level par' : `${toPar > 0 ? '+' : '−'}${Math.abs(toPar)} to par`}
          </p>
        </div>
        <div className="mt-3">
          <Leader label="Putts" value={s.putts} note={s.threePutts > 0 ? plural(s.threePutts, 'three-putt') : undefined} />
          <Leader label="Penalty strokes" value={s.penalties} />
        </div>
      </Card>
      <Card>
        <H2>Holes</H2>
        <p className="mb-2 text-sm text-pencil">Tap a hole to fix it.</p>
        <div className="grid grid-cols-6 gap-1.5">
          {draft.holes.map((h, i) => (
            <button
              key={h.hole}
              type="button"
              onClick={() => update({ stage: 'holes', current: i })}
              className="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-[4px] border-[1.5px] border-rule-strong bg-paper-light/70 active:bg-paper-deep"
              aria-label={`Hole ${h.hole}, par ${h.par}: ${h.strokes}. Tap to fix it.`}
            >
              <span className="caps text-[0.7rem] text-pencil">Hole {h.hole}</span>
              <span className="relative inline-flex h-8 w-8 items-center justify-center font-display text-xl font-bold leading-none">
                {h.strokes}
                <Mark mark={scoreMark(h.strokes, h.par)} />
              </span>
            </button>
          ))}
        </div>
        {draft.holes.length === 18 && (
          <p className="mt-2 font-display text-lg font-semibold tabular-nums">
            Out {sumOf(1, 9)} · In {sumOf(10, 18)} · Total {s.score}
          </p>
        )}
        <p className="mt-1 text-sm text-pencil">Circled: under par. Boxed: bogey. Two boxes: double bogey or worse.</p>
      </Card>
      <Field label="Notes (optional)">
        <textarea className={inputClass} rows={2} value={draft.notes ?? ''} onChange={(e) => update({ notes: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => update({ stage: 'holes', current: draft.holes.length - 1 })}>
          <IconArrowLeft className="shrink-0 text-xl" /> Back
        </Button>
        <Button
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            const { id, promotedTo } = await saveRound({ ...round, notes: draft.notes });
            setDraft(null);
            await setSetting(DRAFT_KEY, '');
            navigate(`/round/${id}?saved=1${promotedTo ? `&promoted=${promotedTo}` : ''}`);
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
