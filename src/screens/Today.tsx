import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { ensureCurrentPlan, setBusyWeek } from '../db/actions';
import { useHandicap } from '../db/useHandicap';
import { chooseFocus, FOCUS_LABEL, FOCUS_WHY, leakLine } from '../domain/focus';
import { DAY_NAMES, DAY_SHORT, LOCATION_LABEL, capacityMinutes, commitmentKept, dayIndex, plannedMinutes, weekStartOf } from '../domain/planner';
import { gateStatus, getStage } from '../domain/stages';
import { getDrill } from '../domain/drills';
import { Button, LinkButton, Card, H2, Highlight, Label, Page, Pill } from '../components/ui';
import { IconChevronRight, IconGear, IconTick } from '../components/icons';
import { Mark } from '../components/Scorecard';
import { HcpChange } from '../components/HcpChange';
import { fmtDate, plural } from '../format';
import { useToday } from '../useToday';

export default function Today() {
  const today = useToday();
  const ws = weekStartOf(today);
  const profile = useLiveQuery(() => db.profile.get('me'));
  const rounds = useLiveQuery(() => db.rounds.toArray(), []);
  const plan = useLiveQuery(() => db.plans.get(ws), [ws]);
  const recentPlans = useLiveQuery(() => db.plans.orderBy('weekStart').reverse().limit(4).toArray(), []);
  const hcp = useHandicap();

  useEffect(() => {
    if (profile && plan === undefined) void ensureCurrentPlan();
  }, [profile, plan]);

  if (!profile || !rounds) return null;
  const stage = getStage(profile.stageReached);
  const gate = gateStatus(rounds, profile.stageReached);
  const focus = chooseFocus(rounds, profile.stageReached, profile.selfReportedLeak);
  const top = focus.rows[0];
  const todayIdx = dayIndex(today);
  const next = plan?.sessions.find((s) => !s.done && s.day >= todayIdx) ?? plan?.sessions.find((s) => !s.done);
  const kept = commitmentKept((recentPlans ?? []).filter((p) => p.weekStart < ws));
  const record = hcp?.record;

  return (
    <Page
      hand
      title={profile.name ? `G’day ${profile.name}` : 'Today'}
      action={
        <Link to="/settings" aria-label="Settings" className="-mr-2 flex h-12 w-12 items-center justify-center rounded-[4px] text-3xl text-pencil active:bg-paper-deep">
          <IconGear />
        </Link>
      }
    >
      <div className="space-y-2">
        <Card tone="cover">
          <div className="flex items-baseline justify-between">
            <p className="caps text-[0.8rem] text-gold">Stage {stage.id} of 4</p>
            <Link to="/progress" className="caps -my-3.5 py-3.5 text-[0.8rem] text-gold underline underline-offset-4">
              Progress
            </Link>
          </div>
          <p className="font-display text-5xl font-bold uppercase leading-none tracking-tight">{stage.name}</p>
          <p className="mt-2 text-course-light">{stage.summary}</p>
          {/* The last five full rounds on a strip of scorecard; any that beat the target get a pencil circle. */}
          <div
            className="mt-3 rounded-[3px] bg-paper px-2 pb-2 pt-1.5 text-ink"
            aria-label={`Last ${gate.window.length} full rounds: ${gate.window.join(', ') || 'none yet'}. ${gate.under} under ${stage.target}; ${gate.needed} needed.`}
          >
            <div aria-hidden className="flex justify-between">
              <span className="caps text-[0.75rem] text-pencil">Last 5 full rounds</span>
              <span className="caps text-[0.75rem] text-mark">Circled = under {stage.target}</span>
            </div>
            <div aria-hidden className="mt-1 grid grid-cols-5 rounded-[2px] border-[1.5px] border-ink">
              {Array.from({ length: 5 }, (_, i) => {
                const s = gate.window[i];
                return (
                  <div key={i} className="relative flex h-12 items-center justify-center border-l border-ink/30 font-display text-2xl font-semibold tabular-nums first:border-l-0">
                    <span className={s === undefined ? 'text-rule-strong' : ''}>{s ?? '–'}</span>
                    {s !== undefined && s < stage.target && <Mark mark="circle" size="h-11 w-11" />}
                  </div>
                );
              })}
            </div>
          </div>
          <p className="mt-2 text-course-light">
            {gate.window.length
              ? `${gate.under} of your last ${plural(gate.window.length, 'full round')} under ${stage.target}. Move up at ${gate.needed}.`
              : `Log full rounds to fill the strip. Move up when ${gate.needed} of 5 are under ${stage.target}.`}
          </p>
        </Card>

        {/* One line for the unofficial handicap */}
        <Link to="/handicap" className="flex min-h-12 items-center gap-2 border-b border-ink/25 py-1.5">
          <span className="font-display text-lg font-semibold uppercase tracking-wide">Handicap</span>
          <Pill tone="mark">Unofficial</Pill>
          <span aria-hidden className="leader" />
          {record?.index != null ? (
            <>
              <span className="font-display text-2xl font-bold tabular-nums">{record.index.toFixed(1)}</span>
              <HcpChange change={record.change} />
            </>
          ) : (
            <span className="text-sm text-pencil">{record ? `${plural(record.scoresToFirst, 'score')} to go` : ''}</span>
          )}
          <IconChevronRight className="shrink-0 text-xl text-pencil" />
        </Link>
      </div>

      <Card>
        <H2>Your #1 shot leak</H2>
        <p className="font-display text-4xl font-bold uppercase leading-none tracking-tight text-course">{FOCUS_LABEL[focus.primary]}</p>
        {focus.basedOn === 'rounds' && top ? (
          <>
            <p className="mt-2 text-lg leading-snug">{leakLine(top.actual, top.target, stage.target)}</p>
            <p className="mt-1 text-sm text-pencil">Counted as: {FOCUS_WHY[top.area].toLowerCase()}.</p>
          </>
        ) : (
          <p className="mt-2">Based on what you told me. Log a round and I’ll work it out from your numbers.</p>
        )}
        {focus.secondary && <p className="mt-1 text-sm text-pencil">Also over target: {FOCUS_LABEL[focus.secondary]} (1 session in 3).</p>}
      </Card>

      {next && (
        <Card tone="next">
          <p className="caps text-[0.85rem]">
            <Highlight>Next up</Highlight> · {next.day === todayIdx ? 'Today' : DAY_NAMES[next.day]}
          </p>
          <p className="mt-1 font-display text-3xl font-bold uppercase leading-none tracking-tight">{getDrill(next.drillId)?.name}</p>
          <p className="mt-1 text-pencil">
            {LOCATION_LABEL[next.location]} · {next.minutes} min · {FOCUS_LABEL[next.focus]}
          </p>
          <LinkButton to={`/practice/session/${encodeURIComponent(next.key)}`} className="mt-3 w-full">
            Start session
          </LinkButton>
        </Card>
      )}

      <Card>
        <div className="flex items-baseline justify-between gap-2">
          <H2>This week</H2>
          {plan?.busy && (
            <Pill tone="mark" tilt>
              Busy week
            </Pill>
          )}
        </div>
        <Label>
          Week of {fmtDate(ws)} · {plan ? plannedMinutes(plan) : 0} of {capacityMinutes(plan?.busy ? [] : profile.slots) || 30} min planned
        </Label>
        <ul className="mt-1 divide-y divide-ink/15">
          {plan?.sessions.map((s) => {
            const d = getDrill(s.drillId);
            const past = s.day < todayIdx;
            return (
              <li key={s.key}>
                <Link to={`/practice/session/${encodeURIComponent(s.key)}`} className="flex items-center gap-3 py-2.5">
                  <span
                    aria-label={s.done ? 'Done' : 'Not done'}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] ${
                      s.done ? 'border-course bg-course text-paper' : past ? 'border-rule-strong text-pencil' : 'border-ink text-ink'
                    }`}
                  >
                    {s.done ? <IconTick className="text-2xl" /> : <span className="caps text-[0.85rem]">{DAY_SHORT[s.day]}</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-semibold ${s.done ? 'text-pencil line-through decoration-1' : ''}`}>{d?.name}</span>
                    <span className="block text-sm text-pencil">
                      {DAY_NAMES[s.day]} · {LOCATION_LABEL[s.location]} · {s.minutes} min
                    </span>
                  </span>
                  <IconChevronRight className="shrink-0 text-xl text-pencil" />
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 -rotate-1 font-hand text-2xl leading-tight text-pencil">Missed one? Let it go. Each week starts fresh.</p>
        <Button variant="secondary" className="mt-3 w-full" onClick={() => setBusyWeek(!plan?.busy)}>
          {plan?.busy ? 'Back to my normal week' : 'Busy week: 3 × 10 min at home'}
        </Button>
        {kept !== null && <p className="mt-2 text-center text-sm text-pencil">Sessions done over the last few weeks: {kept}%</p>}
      </Card>

      <Card>
        <H2>On the course this stage</H2>
        <ol className="space-y-2">
          {stage.strategy.map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="w-4 shrink-0 font-display text-lg font-bold leading-snug text-mark">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
        <LinkButton to="/round" variant="secondary" className="mt-3 w-full">
          Log a round
        </LinkButton>
      </Card>
    </Page>
  );
}
