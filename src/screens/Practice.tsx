import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { logPractice, todayIso } from '../db/actions';
import { getDrill } from '../domain/drills';
import { renderText } from '../domain/handedness';
import { FOCUS_LABEL } from '../domain/focus';
import { DAY_NAMES, LOCATION_LABEL, weekStartOf } from '../domain/planner';
import { DEFAULT_BAG } from '../domain/bag';
import type { BagClub, PracticeLog } from '../domain/types';
import { Button, Card, Field, H2, Label, Leader, Page, Pill, Stepper, inputClass } from '../components/ui';
import { Mark } from '../components/Scorecard';
import { IconRestart, IconTick } from '../components/icons';
import { fmtShort } from '../format';
import { useToday } from '../useToday';

export default function Practice() {
  const { key, drillId } = useParams();
  const navigate = useNavigate();
  // Read the clock once, not on every render.
  const ws = weekStartOf(useToday());
  const profile = useLiveQuery(() => db.profile.get('me'));
  const plan = useLiveQuery(() => db.plans.get(ws), [ws]);
  const session = key ? plan?.sessions.find((s) => s.key === key) : undefined;
  const drill = getDrill(session?.drillId ?? drillId ?? '');
  const history = useLiveQuery(
    () => (drill ? db.practice.where('drillId').equals(drill.id).reverse().sortBy('date') : Promise.resolve([] as PracticeLog[])),
    [drill?.id],
  );
  const minutes = session?.minutes ?? drill?.minMinutes ?? 10;
  const total = minutes * 60;

  const [score, setScore] = useState<number>(0);
  const [scored, setScored] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Countdown timer. It counts against the clock, so it stays right if the phone locks mid-drill.
  // left is null until the timer is first started, so a late-loading plan can still set the minutes.
  const [left, setLeft] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const endsAt = useRef(0);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const s = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        setRunning(false);
        navigator.vibrate?.([200, 100, 200]);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [running]);

  if (!profile) return null;
  if (key && plan === undefined) return <Page title="Practice">Loading…</Page>;
  if (!drill) return <Page title="Practice">That session isn’t in this week’s plan any more.</Page>;

  const h = profile.handedness;
  const remaining = left ?? total;
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  function startOrPause() {
    if (running) return setRunning(false);
    const from = remaining === 0 ? total : remaining;
    endsAt.current = Date.now() + from * 1000;
    setLeft(from);
    setRunning(true);
  }

  async function save() {
    if (!drill) return;
    setSaving(true);
    await logPractice({
      date: todayIso(),
      sessionKey: session?.key,
      drillId: drill.id,
      focus: drill.focus,
      // If the timer wasn't used, count the planned minutes.
      minutes: remaining === total ? minutes : Math.max(1, Math.round((total - remaining) / 60)),
      score: scored ? score : null,
      outOf: drill.measure.outOf,
      note: note.trim(),
    });
    navigate('/');
  }

  const goal = drill.measure.goal;

  return (
    <Page title={drill.name}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <Pill tone="course">{FOCUS_LABEL[drill.focus]}</Pill>
          {session && <Pill>{DAY_NAMES[session.day]}</Pill>}
          <Pill>{session ? LOCATION_LABEL[session.location] : drill.locations.map((l) => LOCATION_LABEL[l]).join(' / ')}</Pill>
          <Pill>{minutes} min</Pill>
          {session?.done && (
            <Pill tone="course">
              <IconTick /> Done
            </Pill>
          )}
        </div>
        <p className="text-lg leading-snug">{drill.why}</p>
        <p className="text-pencil">
          <span className="caps text-[0.8rem] text-ink">You’ll need</span> · {drill.equipment}
        </p>
      </div>

      {session && (
        <Card>
          <H2>1. Warm-up</H2>
          <p>{session.warmUp}</p>
        </Card>
      )}

      <Card>
        <H2>{session ? '2. ' : ''}The drill</H2>
        <ol className="space-y-2">
          {drill.steps.map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="w-4 shrink-0 font-display text-lg font-bold leading-snug text-mark">{i + 1}</span>
              <span>{renderText(s, h)}</span>
            </li>
          ))}
        </ol>
      </Card>

      {(drill.id === 'distances' || drill.id === 'wedge-matrix') && <Carries bag={profile.bag ?? DEFAULT_BAG} wedges={drill.id === 'wedge-matrix'} />}

      <Card tone="box">
        <div className="flex items-baseline justify-between">
          <Label>Timer</Label>
          <Label>{minutes} min</Label>
        </div>
        <p className="py-1 text-center font-display text-7xl font-bold leading-none tabular-nums" aria-live="off" role="timer">
          {mm}:{ss}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant={running ? 'secondary' : 'primary'} onClick={startOrPause}>
            {running ? 'Pause' : left === null ? 'Start timer' : remaining === 0 ? 'Start again' : 'Resume'}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setRunning(false);
              setLeft(null);
            }}
          >
            <IconRestart className="text-xl" /> Reset
          </Button>
        </div>
      </Card>

      <Card>
        <H2>{session ? '3. ' : ''}Measure</H2>
        <p>
          {drill.measure.label}, out of {drill.measure.outOf}. It’s working at <strong>{goal}</strong> or more.
        </p>
        <Stepper
          label="Your score"
          value={score}
          max={drill.measure.outOf}
          onChange={(v) => {
            setScore(v);
            setScored(true);
          }}
        />
        <Field label="Log line (optional)" hint="One line: what you felt, what to try next time.">
          <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Better when I held the finish" />
        </Field>
        <Button className="mt-3 w-full" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : session?.done ? 'Log another go' : 'Done: save session'}
        </Button>
      </Card>

      {history && history.length > 0 && (
        <Card>
          <H2>Your history on this drill</H2>
          <Label>Circled: you hit the goal of {goal}</Label>
          <ul className="mt-1 divide-y divide-ink/15">
            {history.slice(0, 8).map((p) => {
              const hit = p.score !== null && p.score >= goal;
              return (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <span className="w-[5.6rem] shrink-0 font-display text-base tabular-nums">{fmtShort(p.date)}</span>
                  <span className="relative flex h-9 w-14 shrink-0 items-center justify-center font-display text-lg font-semibold tabular-nums">
                    {p.score === null ? <span className="text-pencil">–</span> : `${p.score}/${p.outOf}`}
                    {hit && (
                      <>
                        <Mark mark="circle" size="h-9 w-14" stretch />
                        <span className="sr-only"> (goal hit)</span>
                      </>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-pencil">{p.note}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </Page>
  );
}

/** The carries saved in Your bag, beside the drills that find them. */
function Carries({ bag, wedges }: { bag: BagClub[]; wedges: boolean }) {
  const clubs = bag.filter((c) => !/putter/i.test(c.name) && (!wedges || /wedge/i.test(c.name)));
  const known = clubs.filter((c) => c.carry !== null);
  return (
    <Card tone="box">
      <div className="flex items-center justify-between gap-2">
        <H2 className="mb-0!">Your carries</H2>
        <Link to="/bag" className="caps -my-2 inline-flex min-h-11 items-center text-[0.85rem] text-course underline underline-offset-4">
          Your bag
        </Link>
      </div>
      {known.length === 0 ? (
        <p className="text-pencil">None saved yet. Save them in Your bag after the drill.</p>
      ) : (
        <>
          {(wedges ? clubs : known).map((c) => (
            <Leader key={c.id} label={c.name} value={c.carry === null ? '–' : `${c.carry} m`} />
          ))}
          {!wedges && (
            <p className="mt-1 text-sm text-pencil">
              {known.length} of {clubs.length} clubs have a carry.
            </p>
          )}
        </>
      )}
    </Card>
  );
}
