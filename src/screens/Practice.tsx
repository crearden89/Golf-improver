import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { logPractice, todayIso } from '../db/actions';
import { getDrill } from '../domain/drills';
import { renderText } from '../domain/handedness';
import { FOCUS_LABEL } from '../domain/focus';
import { DAY_NAMES, LOCATION_LABEL, weekStartOf } from '../domain/planner';
import type { PracticeLog } from '../domain/types';
import { Button, Card, Field, H2, Page, Pill, Stepper, inputClass } from '../components/ui';
import { fmtShort } from '../format';

export default function Practice() {
  const { key, drillId } = useParams();
  const navigate = useNavigate();
  const ws = weekStartOf(new Date());
  const profile = useLiveQuery(() => db.profile.get('me'));
  const plan = useLiveQuery(() => db.plans.get(ws), [ws]);
  const session = key ? plan?.sessions.find((s) => s.key === key) : undefined;
  const drill = getDrill(session?.drillId ?? drillId ?? '');
  const history = useLiveQuery(
    () => (drill ? db.practice.where('drillId').equals(drill.id).reverse().sortBy('date') : Promise.resolve([] as PracticeLog[])),
    [drill?.id],
  );
  const minutes = session?.minutes ?? drill?.minMinutes ?? 10;

  const [score, setScore] = useState<number>(0);
  const [scored, setScored] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Countdown timer
  const [remaining, setRemaining] = useState(minutes * 60);
  const [running, setRunning] = useState(false);
  const tick = useRef<number | undefined>(undefined);
  useEffect(() => setRemaining(minutes * 60), [minutes]);
  useEffect(() => {
    if (!running) return;
    tick.current = window.setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => window.clearInterval(tick.current);
  }, [running]);
  useEffect(() => {
    if (remaining === 0 && running) {
      setRunning(false);
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [remaining, running]);

  if (!profile) return null;
  if (key && plan === undefined) return <Page title="Practice">Loading…</Page>;
  if (!drill) return <Page title="Practice">That session isn’t in this week’s plan any more.</Page>;

  const h = profile.handedness;
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  async function save() {
    if (!drill) return;
    setSaving(true);
    await logPractice({
      date: todayIso(),
      sessionKey: session?.key,
      drillId: drill.id,
      focus: drill.focus,
      // If the timer wasn't used, count the planned minutes.
      minutes: remaining === minutes * 60 ? minutes : Math.max(1, Math.round((minutes * 60 - remaining) / 60)),
      score: scored ? score : null,
      outOf: drill.measure.outOf,
      note: note.trim(),
    });
    navigate('/');
  }

  return (
    <Page title={drill.name}>
      <div className="flex flex-wrap gap-2">
        <Pill tone="course">{FOCUS_LABEL[drill.focus]}</Pill>
        {session && <Pill>{DAY_NAMES[session.day]}</Pill>}
        <Pill>{session ? LOCATION_LABEL[session.location] : drill.locations.map((l) => LOCATION_LABEL[l]).join(' / ')}</Pill>
        <Pill>{minutes} min</Pill>
        {session?.done && <Pill tone="course">Done ✓</Pill>}
      </div>

      <Card>
        <p className="text-stone-700">{drill.why}</p>
        <p className="mt-2 text-sm text-stone-500">You’ll need: {drill.equipment}</p>
      </Card>

      {session && (
        <Card>
          <H2>1. Warm-up</H2>
          <p className="text-stone-700">{session.warmUp}</p>
        </Card>
      )}

      <Card>
        <H2>{session ? '2. ' : ''}The drill</H2>
        <ol className="list-decimal space-y-2 pl-5 text-stone-800">
          {drill.steps.map((s) => (
            <li key={s}>{renderText(s, h)}</li>
          ))}
        </ol>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-4xl font-bold tabular-nums" aria-live="off" role="timer">
            {mm}:{ss}
          </p>
          <div className="flex gap-2">
            <Button variant={running ? 'secondary' : 'primary'} onClick={() => setRunning((r) => !r)}>
              {running ? 'Pause' : remaining === minutes * 60 ? 'Start timer' : 'Resume'}
            </Button>
            <Button variant="ghost" onClick={() => (setRunning(false), setRemaining(minutes * 60))}>
              Reset
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <H2>{session ? '3. ' : ''}Measure</H2>
        <p className="text-stone-700">
          {drill.measure.label}, out of {drill.measure.outOf}. It’s working at <strong>{drill.measure.goal}</strong> or more.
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
          <ul className="divide-y divide-stone-100 text-sm">
            {history.slice(0, 8).map((p) => (
              <li key={p.id} className="flex justify-between gap-2 py-2">
                <span className="text-stone-600">{fmtShort(p.date)}</span>
                <span className="font-semibold">{p.score === null ? '–' : `${p.score}/${p.outOf}`}</span>
                <span className="flex-1 truncate text-right text-stone-500">{p.note}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Page>
  );
}
