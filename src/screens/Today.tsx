import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { ensureCurrentPlan, setBusyWeek } from '../db/actions';
import { chooseFocus, FOCUS_LABEL, FOCUS_WHY } from '../domain/focus';
import { DAY_NAMES, LOCATION_LABEL, capacityMinutes, commitmentKept, dayIndex, plannedMinutes, weekStartOf } from '../domain/planner';
import { gateStatus, getStage } from '../domain/stages';
import { getDrill } from '../domain/drills';
import { Button, LinkButton, Card, H2, Page, Pill } from '../components/ui';
import { fmtDate, fmtNum } from '../format';

export default function Today() {
  const today = new Date();
  const ws = weekStartOf(today);
  const profile = useLiveQuery(() => db.profile.get('me'));
  const rounds = useLiveQuery(() => db.rounds.toArray(), []);
  const plan = useLiveQuery(() => db.plans.get(ws), [ws]);
  const recentPlans = useLiveQuery(() => db.plans.orderBy('weekStart').reverse().limit(4).toArray(), []);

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

  return (
    <Page
      title={profile.name ? `G’day ${profile.name}` : 'Today'}
      action={
        <Link to="/settings" aria-label="Settings" className="rounded-xl p-3 text-2xl text-stone-600 active:bg-stone-100">
          ⚙
        </Link>
      }
    >
      <Card className="bg-fairway-900 text-white ring-0 ring-transparent">
        <div className="flex items-baseline justify-between">
          <div>
            <p className="text-sm uppercase tracking-wide text-fairway-100">Stage {stage.id} of 4</p>
            <p className="text-2xl font-bold">{stage.name}</p>
          </div>
          <Link to="/progress" className="text-sm text-fairway-100 underline">
            Progress
          </Link>
        </div>
        <p className="mt-2 text-fairway-50">{stage.summary}</p>
        <div className="mt-3" aria-label={`${gate.under} of the last ${gate.window.length} full rounds under ${stage.target}; ${gate.needed} needed`}>
          <div className="flex gap-1">
            {Array.from({ length: 5 }, (_, i) => {
              const s = gate.window[i];
              const ok = s !== undefined && s < stage.target;
              return (
                <div
                  key={i}
                  className={`flex h-10 flex-1 items-center justify-center rounded-lg text-sm font-bold ${
                    s === undefined ? 'bg-fairway-800 text-fairway-600' : ok ? 'bg-yellow-300 text-stone-900' : 'bg-fairway-700 text-white'
                  }`}
                >
                  {s ?? '–'}
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-sm text-fairway-100">
            Last 5 full rounds: {gate.under} under {stage.target}. Move up at {gate.needed}.
          </p>
        </div>
      </Card>

      <Card>
        <H2>Your #1 shot leak</H2>
        <p className="text-xl font-bold text-fairway-900">{FOCUS_LABEL[focus.primary]}</p>
        {focus.basedOn === 'rounds' && top ? (
          <p className="text-stone-700">
            {FOCUS_WHY[top.area]}: about <strong>{fmtNum(top.actual)}</strong> shots per round. Target at this stage:{' '}
            {fmtNum(top.target)}.
          </p>
        ) : (
          <p className="text-stone-700">Based on what you told me. Log a round and I’ll work it out from your numbers.</p>
        )}
        {focus.secondary && (
          <p className="mt-1 text-sm text-stone-600">Also over target: {FOCUS_LABEL[focus.secondary]} (1 session in 3).</p>
        )}
      </Card>

      {next && (
        <Card className="ring-2 ring-fairway-600">
          <p className="text-sm font-semibold uppercase tracking-wide text-fairway-700">
            Next up · {next.day === todayIdx ? 'Today' : DAY_NAMES[next.day]}
          </p>
          <p className="text-xl font-bold">{getDrill(next.drillId)?.name}</p>
          <p className="text-stone-600">
            {LOCATION_LABEL[next.location]} · {next.minutes} min · {FOCUS_LABEL[next.focus]}
          </p>
          <LinkButton to={`/practice/session/${encodeURIComponent(next.key)}`} className="mt-3 w-full">Start session</LinkButton>
        </Card>
      )}

      <Card>
        <div className="flex items-center justify-between">
          <H2>This week</H2>
          {plan?.busy && <Pill tone="amber">Busy week</Pill>}
        </div>
        <p className="mb-2 text-sm text-stone-600">
          Week of {fmtDate(ws)} · {plan ? plannedMinutes(plan) : 0} of {capacityMinutes(plan?.busy ? [] : profile.slots) || 30} min
          planned
        </p>
        <ul className="divide-y divide-stone-100">
          {plan?.sessions.map((s) => {
            const d = getDrill(s.drillId);
            return (
              <li key={s.key}>
                <Link to={`/practice/session/${encodeURIComponent(s.key)}`} className="flex items-center gap-3 py-3">
                  <span
                    aria-label={s.done ? 'Done' : 'Not done'}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      s.done ? 'bg-fairway-700 text-white' : s.day < todayIdx ? 'bg-stone-100 text-stone-400' : 'bg-fairway-100 text-fairway-900'
                    }`}
                  >
                    {s.done ? '✓' : DAY_NAMES[s.day].slice(0, 2)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{d?.name}</span>
                    <span className="block text-sm text-stone-600">
                      {DAY_NAMES[s.day]} · {LOCATION_LABEL[s.location]} · {s.minutes} min
                    </span>
                  </span>
                  <span aria-hidden className="text-stone-400">›</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-sm text-stone-600">Missed one? Let it go. Each week starts fresh; nothing piles up.</p>
        <Button variant="secondary" className="mt-3 w-full" onClick={() => setBusyWeek(!plan?.busy)}>
          {plan?.busy ? 'Back to my normal week' : 'Busy week: just 3 × 10 min at home'}
        </Button>
        {kept !== null && <p className="mt-2 text-center text-sm text-stone-600">Sessions done over the last few weeks: {kept}%</p>}
      </Card>

      <Card>
        <H2>On the course this stage</H2>
        <ul className="list-disc space-y-1 pl-5 text-stone-700">
          {stage.strategy.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        <LinkButton to="/round" variant="secondary" className="mt-3 w-full">Log a round</LinkButton>
      </Card>
    </Page>
  );
}
