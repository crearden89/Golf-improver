import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { todayIso } from '../db/actions';
import { useHandicap } from '../db/useHandicap';
import { dailyHandicap, scoreToLower, type HandicapRecord, type HcpFactor, type RecordEntry, type ScoreInput } from '../domain/handicap';
import { isRated, ratingFor, type MissingRatings, type RatedCourse } from '../domain/handicapData';
import type { Course, PastScore } from '../domain/types';
import { howIndexIsMade } from '../domain/handicapText';
import { Button, Card, Field, H2, Label, Leader, LinkButton, Page, Pill, Segmented, inputClass } from '../components/ui';
import { HcpChart } from '../components/HcpChart';
import { HcpChange } from '../components/HcpChange';
import { Mark } from '../components/Scorecard';
import { IconChevronRight } from '../components/icons';
import { fmtShort, plural } from '../format';

type Holes = '18' | 'front' | 'back';
const HOLE_OPTIONS: { value: Holes; label: string }[] = [
  { value: '18', label: '18 holes' },
  { value: 'front', label: 'Front 9' },
  { value: 'back', label: 'Back 9' },
];

export default function Handicap() {
  const hcp = useHandicap();
  if (!hcp) return null;
  const { record, missing } = hcp;
  return (
    <Page
      title="Handicap"
      action={
        <span className="mb-1">
          <Pill tone="mark" tilt>
            Unofficial
          </Pill>
        </span>
      }
    >
      <IndexBox record={record} />
      <DailyHandicap hcp={hcp} />
      {record.points.length > 1 && (
        <Card>
          <H2>Trend</H2>
          <HcpChart points={record.points} />
        </Card>
      )}
      <Scores record={record} typed={hcp.scores} />
      {missing.length > 0 && <Missing missing={missing} />}
      <div className="grid grid-cols-2 gap-2">
        <LinkButton to="/handicap/add" variant="secondary">
          Add a past score
        </LinkButton>
        <LinkButton to="/courses" variant="secondary">
          Courses
        </LinkButton>
      </div>
      <HowItWorks />
    </Page>
  );
}

function IndexBox({ record }: { record: HandicapRecord }) {
  const pending = record.pendingNine && (
    <p className="mt-2 text-sm text-pencil">
      Your 9 holes at {record.pendingNine.label} on {fmtShort(record.pendingNine.date)} count once there’s another 9 to pair them with.
    </p>
  );
  if (record.index === null) {
    return (
      <Card tone="box">
        <Label>Handicap index</Label>
        <p className="font-display text-5xl font-bold uppercase leading-none">Not yet</p>
        <p className="mt-2">
          {record.entries.length === 0
            ? 'Three 18-hole scores make your first handicap. Log rounds, or add scores from old cards.'
            : `${plural(record.scoresToFirst, 'more 18-hole score')} and you’ll have your first handicap.`}
        </p>
        {pending}
      </Card>
    );
  }
  return (
    <Card tone="box">
      <div className="flex items-baseline justify-between gap-2">
        <Label>Handicap index</Label>
        {record.change !== null && (
          <span className="flex items-baseline gap-1.5">
            <HcpChange change={record.change} />
            <span className="text-sm text-pencil">since your last score</span>
          </span>
        )}
      </div>
      <p className="font-display text-[5.5rem] font-bold leading-[0.9]">{record.index.toFixed(1)}</p>
      <p className="mt-2">{howIndexIsMade(record.used, record.considered, record.adjust)}</p>
      {pending}
    </Card>
  );
}

function DailyHandicap({ hcp }: { hcp: NonNullable<ReturnType<typeof useHandicap>> }) {
  const { record, inputs, factor, courses, rounds } = hcp;
  const rated = courses.filter(isRated);
  const latest = [...rounds].sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.courseId;
  const [courseId, setCourseId] = useState<number | undefined>(undefined);
  const [holes, setHoles] = useState<Holes>('18');
  const course = rated.find((c) => c.id === courseId) ?? rated.find((c) => c.id === latest) ?? rated[0];
  const n: 9 | 18 = holes === '18' ? 18 : 9;
  const pars = course ? (holes === '18' ? course.pars : holes === 'front' ? course.pars.slice(0, 9) : course.pars.slice(9, 18)) : [];
  const par = pars.reduce((a, b) => a + b, 0);
  const rating = course ? ratingFor(course, n, par) : null;
  const dh = record.index !== null && rating ? dailyHandicap(record.index, rating, n, factor) : null;
  const { scratch, slope } = rating ?? { scratch: 0, slope: 0 };

  return (
    <Card>
      <H2>Daily Handicap</H2>
      <Segmented<HcpFactor | ''>
        label="Golf Australia has one formula for men and boys and another for women and girls. Which is yours?"
        value={factor ?? ''}
        onChange={(v) => v && db.profile.update('me', { hcpFactor: v })}
        cols={2}
        options={[
          { value: 'men', label: 'Men and boys' },
          { value: 'women', label: 'Women and girls' },
        ]}
      />
      {!course ? (
        <p className="mt-2">
          Add a course’s Scratch Rating and Slope Rating (they’re on its scorecard) to see your Daily Handicap there.{' '}
          <Link to="/courses" className="font-semibold text-course underline underline-offset-4">
            Courses
          </Link>
        </p>
      ) : (
        <>
          <Field label="Course">
            <select className={inputClass} value={course.id} onChange={(e) => setCourseId(Number(e.target.value))}>
              {rated.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.tees ? ` (${c.tees} tees)` : ''}
                </option>
              ))}
            </select>
          </Field>
          <Segmented value={holes} onChange={setHoles} options={HOLE_OPTIONS} />
          {dh !== null && factor ? (
            <div className="mt-2">
              <Leader label="Daily Handicap" value={dh} />
              <Leader label="Play to it" value={par + dh} note={`par ${par}`} />
              {n === 18 && <LowersIt course={course} inputs={inputs} factor={factor} />}
            </div>
          ) : (
            <p className="mt-2 text-pencil">{dh === null ? 'Your Daily Handicap shows here once you have a handicap.' : 'Pick men and boys or women and girls above to see it.'}</p>
          )}
          <p className="mt-1 text-sm text-pencil">
            {course.tees ? `${course.tees} tees: ` : ''}Scratch Rating {scratch.toFixed(1)}, Slope {slope}
            {n === 9 && ', worked out as half the 18-hole Scratch Rating'}.{' '}
            <Link to={`/courses/${course.id}`} className="py-3.5 text-course underline underline-offset-2">
              Change
            </Link>
          </p>
        </>
      )}
    </Card>
  );
}

/** "Lowers your handicap: 96 or better". Found by trying each score, so it's kept between renders. */
function LowersIt({ course, inputs, factor }: { course: RatedCourse; inputs: ScoreInput[]; factor: HcpFactor | null }) {
  const [today] = useState(todayIso);
  const lower = useMemo(
    () => scoreToLower(inputs, ratingFor(course, 18, course.pars.reduce((a, b) => a + b, 0)), today, factor),
    [course, inputs, today, factor],
  );
  return lower === null ? null : <Leader label="Lowers your handicap" value={`${lower} or better`} />;
}

/** Short notes under a score: 9-hole pairs, trims, exceptional-score cuts. */
function entryNotes(e: RecordEntry, record: HandicapRecord): string[] {
  const notes: string[] = [];
  const details = e.sourceIds.map((id) => record.byId[id]).filter(Boolean);
  if (e.sourceIds.length === 2) notes.push('two 9s');
  if (e.sourceIds.every((id) => id.startsWith('s'))) notes.push('typed in');
  const trimmed = details.reduce((t, d) => t + d.capped.length, 0);
  if (trimmed) notes.push(`${plural(trimmed, 'hole')} trimmed`);
  if (details.some((d) => d.approximate)) notes.push('approximate (no stroke index)');
  if (e.exceptional) notes.push(`exceptional: ${e.exceptional}.0 off the last 20`);
  else if (e.esr < 0) notes.push(`${e.esr.toFixed(1)} for an exceptional score`);
  return notes;
}

const NINE_NAME = { front: 'front 9', back: 'back 9' } as const;

function Scores({ record, typed }: { record: HandicapRecord; typed: PastScore[] }) {
  const shown = record.entries.slice(-20).reverse();
  if (shown.length === 0 && typed.length === 0) return null;
  const counting = new Set(record.counting);
  return (
    <Card>
      <H2>{shown.length === 0 ? 'Your scores' : record.entries.length >= 20 ? 'Your last 20 scores' : `Your ${plural(shown.length, 'score')}`}</H2>
      {shown.length === 0 && <p className="text-pencil">None count yet. The ones you typed in are below.</p>}
      {record.index !== null && (
        <Label>
          Circled: the {plural(record.used, 'score')} that {record.used === 1 ? 'counts' : 'count'}
        </Label>
      )}
      {shown.length > 0 && (
      <table className="mt-1 w-full table-fixed">
        <thead>
          <tr className="caps text-left text-[0.75rem] text-pencil">
            <th scope="col" className="w-[5.6rem] py-1 font-semibold">
              Date
            </th>
            <th scope="col" className="py-1 font-semibold">
              Course
            </th>
            <th scope="col" className="w-[3.2rem] py-1 text-right font-semibold">
              Score
            </th>
            <th scope="col" className="w-[4.2rem] py-1 pr-1 text-right font-semibold">
              Diff
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/15">
          {shown.map((e) => {
            const eff = Math.round((e.differential + e.esr) * 10) / 10;
            const only = e.sourceIds.length === 1 ? e.sourceIds[0] : null;
            // A logged round opens its summary; a typed-in score opens the form to change it.
            const to = only?.startsWith('r') ? `/round/${only.slice(1)}` : only?.startsWith('s') ? `/handicap/add?id=${only.slice(1)}` : null;
            const notes = entryNotes(e, record);
            const counts = counting.has(e.id);
            return (
              <tr key={e.id} className="align-top">
                <td className="py-2 font-display text-base tabular-nums">{fmtShort(e.date)}</td>
                <td className="py-2 pr-2">
                  <span className="block truncate">
                    {to ? (
                      <Link to={to} className="-my-2.5 inline-block py-2.5 underline decoration-ink/30 underline-offset-2">
                        {e.label}
                      </Link>
                    ) : (
                      e.label
                    )}
                  </span>
                  {notes.length > 0 && <span className="block text-xs leading-snug text-pencil">{notes.join(' · ')}</span>}
                </td>
                <td className="py-2 text-right font-display text-lg font-semibold tabular-nums">{e.adjusted}</td>
                <td className="py-2 pr-1 text-right">
                  <span className="relative inline-block px-1.5 font-display text-lg font-semibold tabular-nums">
                    {eff.toFixed(1)}
                    {counts && (
                      <>
                        <Mark mark="circle" size="h-9 w-[3.6rem]" stretch />
                        <span className="sr-only"> (counts)</span>
                      </>
                    )}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      )}
      {record.entries.length > 20 && <p className="mt-1 text-sm text-pencil">{plural(record.entries.length - 20, 'older score')} no longer count.</p>}
      {typed.length > 0 && (
        <details className="mt-2">
          <summary className="caps min-h-11 cursor-pointer text-[0.85rem] text-pencil">Scores you typed in ({typed.length}): change or delete</summary>
          <ul className="divide-y divide-ink/15">
            {[...typed]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((s) => (
                <li key={s.id}>
                  <Link to={`/handicap/add?id=${s.id}`} className="flex min-h-12 items-center gap-3 py-1.5 active:bg-paper-deep">
                    <span className="w-[5.6rem] shrink-0 font-display text-base tabular-nums">{fmtShort(s.date)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {s.courseName}
                      <span className="text-pencil"> · {s.holes === 18 ? '18 holes' : NINE_NAME[s.nine ?? 'front']}</span>
                    </span>
                    <span className="shrink-0 font-display text-lg font-semibold tabular-nums">{s.score}</span>
                    <IconChevronRight className="shrink-0 text-xl text-pencil" />
                  </Link>
                </li>
              ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

function Missing({ missing }: { missing: MissingRatings[] }) {
  return (
    <Card>
      <H2>Not counting yet</H2>
      <p className="text-sm text-pencil">These need the course’s Scratch Rating and Slope Rating, which are printed on its scorecard.</p>
      <ul className="mt-1 divide-y divide-ink/15">
        {missing.map((m) => (
          <li key={`${m.courseId ?? ''}-${m.courseName}`}>
            <Link to={m.courseId !== undefined ? `/courses/${m.courseId}` : '/courses'} className="flex min-h-12 items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{m.courseName}</span>
                <span className="block text-sm text-pencil">{plural(m.count, 'score')} waiting</span>
              </span>
              <span className="caps text-[0.85rem] text-course">Add ratings</span>
              <IconChevronRight className="shrink-0 text-xl text-course" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function HowItWorks() {
  return (
    <details className="border-t-[1.5px] border-ink">
      <summary className="flex min-h-12 cursor-pointer items-center font-display text-xl font-bold uppercase tracking-wide">How it’s worked out</summary>
      <div className="space-y-2 pb-2">
        <p>It follows the World Handicap System as Golf Australia runs it, including the changes from 02/10/2025.</p>
        <p>
          <strong>Each score</strong> becomes a Score Differential: 113{'\u00a0'}÷ Slope Rating × (adjusted score − Scratch Rating).
        </p>
        <p>
          <strong>The adjusted score</strong> caps each hole at net double bogey: par, plus 2, plus the shots you get on that hole. Before you have a
          handicap, the cap is par{'\u00a0'}+{'\u00a0'}5.
        </p>
        <p>
          <strong>Your handicap</strong> is the average of your best 8 differentials from your last 20 scores. With fewer than 20 it uses fewer, and takes a
          little off when you have 3, 4 or 6. Two 9-hole scores join up into one 18-hole score.
        </p>
        <p>
          <strong>An exceptional score</strong>, 7 or more below your handicap, takes 1.0 off your last 20 differentials (2.0 when it’s 10 or more below).
        </p>
        <p>
          <strong>From 20 scores on</strong>, it can’t rise more than 5.0 above your lowest handicap of the past 12 months, and any rise past 3.0 is halved.
        </p>
        <p>
          <strong>Daily Handicap:</strong> (handicap × Slope ÷ 113 + Scratch Rating − par) × 0.93 × 0.9986 for men and boys, or × 1.0483 for women and
          girls, rounded. For 9 holes, half your handicap and the 9-hole ratings.
        </p>
        <p className="rounded-[4px] border-[1.5px] border-mark/70 p-3">
          <strong>Why it’s unofficial:</strong> Golf Australia also adjusts each day’s scores for the conditions, which this app can’t know, and only
          scores entered through a club count. Scores you type in are taken as already adjusted. Use it as a guide, not for competitions.
        </p>
      </div>
    </details>
  );
}

/**
 * Add a score from an old card, so the handicap starts from your history.
 * With `?id=N` it opens a score typed in before, to change or delete it.
 */
export function PastScoreForm() {
  const [params] = useSearchParams();
  const raw = params.get('id');
  const id = raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
  const courses = useLiveQuery(() => db.courses.orderBy('name').toArray(), []);
  // undefined while loading, null when there is no score to open.
  const existing = useLiveQuery<PastScore | null>(() => (id === null ? Promise.resolve(null) : db.scores.get(id).then((s) => s ?? null)), [id]);
  if (!courses || existing === undefined) return null;
  if (raw !== null && !existing) {
    return (
      <Page title="Edit score">
        <p>That score isn’t on this phone any more.</p>
        <LinkButton to="/handicap" variant="secondary">
          Back to your handicap
        </LinkButton>
      </Page>
    );
  }
  return <ScoreForm key={existing?.id ?? 'new'} courses={courses} existing={existing} />;
}

function ScoreForm({ courses, existing }: { courses: Course[]; existing: PastScore | null }) {
  const navigate = useNavigate();
  const [today] = useState(todayIso);
  const [date, setDate] = useState(existing?.date ?? today);
  const [courseId, setCourseId] = useState<number | undefined>(existing?.courseId);
  const [holes, setHoles] = useState<Holes>(!existing || existing.holes === 18 ? '18' : (existing.nine ?? 'front'));
  const [score, setScore] = useState(existing ? String(existing.score) : '');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const course = courses.find((c) => c.id === courseId) ?? courses[0];
  // A restored backup could hold a score whose course has gone: say so rather than move it quietly.
  const courseGone = !!existing && !courses.some((c) => c.id === existing.courseId);
  const nine = holes !== '18';
  const n = Number(score);
  const inRange = Number.isInteger(n) && n >= (nine ? 25 : 50) && n <= (nine ? 100 : 200);
  const valid = !!course && inRange && date !== '' && date <= today;

  const write = async (change: () => Promise<unknown>) => {
    setSaving(true);
    setFailed(false);
    try {
      await change();
      navigate('/handicap', { replace: true });
    } catch {
      setSaving(false);
      setFailed(true);
    }
  };

  const save = () => {
    if (!course || !valid) return;
    const row: PastScore = {
      date,
      courseId: course.id,
      courseName: course.name,
      holes: nine ? 9 : 18,
      ...(nine ? { nine: holes as 'front' | 'back' } : {}),
      score: n,
    };
    // put replaces the whole row, so a 9 changed to 18 loses its "nine".
    void write(() => (existing?.id ? db.scores.put({ ...row, id: existing.id }) : db.scores.add(row)));
  };

  const remove = () => {
    const scoreId = existing?.id;
    if (scoreId === undefined || !window.confirm('Delete this score? Your handicap is worked out again without it.')) return;
    void write(() => db.scores.delete(scoreId));
  };

  return (
    <Page title={existing ? 'Edit score' : 'Past score'}>
      <p>
        {existing
          ? 'Fix the date, course or score. Your handicap is worked out again when you save.'
          : 'Add scores from old cards so your handicap starts from your history, not from scratch.'}
      </p>
      <Card tone="box">
        <Field label="Date">
          <input type="date" max={today} className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {course ? (
          <Field label="Course">
            <select className={inputClass} value={course.id} onChange={(e) => setCourseId(Number(e.target.value))}>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="py-2">Set up the course first, with its pars and ratings.</p>
        )}
        {courseGone && course && (
          <p className="text-sm text-mark">This score was at {existing.courseName}, which isn’t on this phone any more. Pick the course to keep it under.</p>
        )}
        <Link to="/courses/new" className="caps inline-flex min-h-11 items-center text-[0.85rem] text-course underline underline-offset-4">
          Set up another course
        </Link>
        <Segmented label="Holes" value={holes} onChange={setHoles} options={HOLE_OPTIONS} />
        <Field label="Score" hint="The adjusted score if your card shows one (each hole capped at net double bogey). Otherwise your total.">
          <input
            className={`${inputClass} font-display text-2xl`}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            value={score}
            onChange={(e) => setScore(e.target.value.replace(/\D/g, '').slice(0, 3))}
            placeholder={nine ? 'e.g. 52' : 'e.g. 104'}
          />
        </Field>
        {score !== '' && !inRange && <p className="text-sm text-mark">{nine ? 'A 9-hole score is between 25 and 100.' : 'An 18-hole score is between 50 and 200.'}</p>}
        {course && !isRated(course) && (
          <p className="mt-1 text-sm text-mark">{course.name} has no ratings yet, so this score counts once you add them.</p>
        )}
      </Card>
      {failed && (
        <p role="alert" className="text-mark">
          Couldn’t save that on this phone. Try again.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => navigate(-1)}>
          Cancel
        </Button>
        <Button disabled={!valid || saving} onClick={save}>
          {saving ? 'Saving…' : existing ? 'Save changes' : 'Save score'}
        </Button>
      </div>
      {existing && (
        <Button variant="danger" disabled={saving} onClick={remove}>
          Delete this score
        </Button>
      )}
    </Page>
  );
}
