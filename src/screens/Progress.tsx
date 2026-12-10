import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { useHandicap } from '../db/useHandicap';
import { STAGES, gateStatus } from '../domain/stages';
import { FOCUS_LABEL, LEAK_WINDOW, rankLeaks } from '../domain/focus';
import { honourBoard } from '../domain/honours';
import { newestFirst, roundStats } from '../domain/stats';
import { commitmentKept, isoDate } from '../domain/planner';
import { Card, H2, Highlight, Label, Leader, Page, Pill } from '../components/ui';
import { BenchmarkTable } from '../components/BenchmarkTable';
import { ScoreChart } from '../components/ScoreChart';
import { HonourBoard } from '../components/HonourBoard';
import { HcpChange } from '../components/HcpChange';
import { IconChevronRight, IconTick } from '../components/icons';
import { fmtNum, fmtShort, plural } from '../format';
import { useToday } from '../useToday';

export default function Progress() {
  const profile = useLiveQuery(() => db.profile.get('me'));
  const rounds = useLiveQuery(() => db.rounds.toArray(), []);
  const practice = useLiveQuery(() => db.practice.toArray(), []);
  const plans = useLiveQuery(() => db.plans.toArray(), []);
  const hcp = useHandicap();
  // The last 28 days, ending today; useToday moves on when the day does.
  const today = useToday();
  const last28 = isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 28));
  if (!profile || !rounds || !practice || !plans) return null;

  const stage = STAGES[profile.stageReached - 1];
  const recent = newestFirst(rounds).slice(0, LEAK_WINDOW);
  const leaks = rankLeaks(rounds, profile.stageReached);
  const gate = gateStatus(rounds, profile.stageReached);
  const maxLeak = Math.max(1, ...leaks.map((l) => Math.max(l.actual, l.target)));
  const practice28 = practice.filter((p) => p.date >= last28);
  const minutes28 = practice28.reduce((t, p) => t + p.minutes, 0);
  const kept = commitmentKept(plans);
  const honours = honourBoard(rounds, hcp?.record.points ?? []);
  const record = hcp?.record;

  return (
    <Page title="Progress">
      <HonourBoard honours={honours} />

      <Link
        to="/handicap"
        className="flex min-h-14 items-center gap-2 rounded-[4px] border-[1.5px] border-ink bg-paper-light/70 px-3 py-2 active:bg-paper-deep"
      >
        <span className="font-display text-xl font-bold uppercase tracking-wide">Handicap</span>
        <Pill tone="mark">Unofficial</Pill>
        <span aria-hidden className="leader" />
        {record?.index != null ? (
          <>
            <HcpChange change={record.change} />
            <span className="font-display text-3xl font-bold tabular-nums">{record.index.toFixed(1)}</span>
          </>
        ) : (
          <span className="font-display text-lg font-semibold text-pencil">Not yet</span>
        )}
        <IconChevronRight className="shrink-0 text-xl text-pencil" />
      </Link>

      <Card>
        <H2>The ladder</H2>
        <ol className="divide-y divide-ink/15">
          {STAGES.map((s) => {
            const state = s.id < stage.id ? 'done' : s.id === stage.id ? 'now' : 'next';
            return (
              <li key={s.id} className="flex items-center gap-3 py-2">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] border-[1.5px] font-display text-xl font-bold ${
                    state === 'done' ? 'border-course bg-course text-paper' : state === 'now' ? 'border-ink text-ink' : 'border-rule-strong text-pencil'
                  }`}
                >
                  {state === 'done' ? (
                    <>
                      <IconTick className="text-2xl" />
                      <span className="sr-only">Passed:</span>
                    </>
                  ) : (
                    s.id
                  )}
                </span>
                <span className="min-w-0">
                  <span className={`block font-display text-xl font-bold uppercase tracking-wide ${state === 'next' ? 'text-pencil' : 'text-ink'}`}>
                    {state === 'now' ? <Highlight>{s.name}</Highlight> : s.name}
                  </span>
                  {state === 'now' && (
                    <span className="block text-sm text-pencil">
                      {gate.window.length === 0
                        ? `Beat ${s.target} in ${gate.needed} of your last 5 full rounds to move up.`
                        : `${gate.under} of your last ${plural(gate.window.length, 'full round')} under ${s.target}. ${gate.needed} of 5 needed to move up.`}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </Card>

      <Card>
        <H2>Score trend</H2>
        <ScoreChart rounds={rounds} target={stage.target} />
      </Card>

      {recent.length > 0 && (
        <Card>
          <BenchmarkTable rounds={recent} stage={stage.id} caption={`Your last ${plural(recent.length, 'round')} against the ${stage.name} targets`} />
        </Card>
      )}

      {leaks.length > 0 && (
        <Card>
          <H2>Shots lost per round, by area</H2>
          <p className="mb-2 text-sm text-pencil">
            Your last {plural(recent.length, 'round')}. The upright line is what’s fine at {stage.name}; red is the part over it.
          </p>
          <ul className="space-y-3">
            {leaks.map((l) => {
              const tPct = (l.target / maxLeak) * 100;
              const aPct = (l.actual / maxLeak) * 100;
              return (
                <li key={l.area}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span>{FOCUS_LABEL[l.area]}</span>
                    <span className="shrink-0 font-display text-lg font-semibold tabular-nums">{fmtNum(l.actual)}</span>
                  </div>
                  <div className="relative mt-1 h-3 rounded-[2px] bg-paper-deep" aria-hidden>
                    <div className="absolute inset-y-0 left-0 rounded-l-[2px] bg-ink" style={{ width: `${Math.min(aPct, tPct)}%` }} />
                    {l.gap > 0 && <div className="absolute inset-y-0 bg-mark" style={{ left: `${tPct}%`, width: `${aPct - tPct}%` }} />}
                    <div className="absolute -top-1 h-5 w-[2px] bg-ink" style={{ left: `calc(${tPct}% - 1px)` }} />
                  </div>
                  <p className="mt-0.5 text-sm text-pencil">
                    {l.gap > 0 ? <span className="text-mark">over by {fmtNum(l.gap)}</span> : 'within what’s fine'} · aim {l.target}
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card>
        <H2>Practice</H2>
        <Leader label="Last 4 weeks" value={`${minutes28} min`} note={plural(practice28.length, 'session')} />
        {kept !== null && <Leader label="Planned sessions done, all weeks" value={`${kept}%`} />}
      </Card>

      <Card>
        <H2>All rounds</H2>
        {rounds.length === 0 ? (
          <p className="text-pencil">No rounds yet.</p>
        ) : (
          <table className="w-full table-fixed">
            <thead>
              <tr className="caps text-left text-[0.75rem] text-pencil">
                <th scope="col" className="w-[5.6rem] py-1 font-semibold">
                  Date
                </th>
                <th scope="col" className="py-1 font-semibold">
                  Course
                </th>
                <th scope="col" className="w-[3.2rem] py-1 text-right font-semibold">
                  Holes
                </th>
                <th scope="col" className="w-[3.4rem] py-1 text-right font-semibold">
                  Score
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/15">
              {newestFirst(rounds).map((r) => {
                const s = roundStats(r);
                return (
                  <tr key={r.id}>
                    <td className="py-2 font-display text-base tabular-nums">{fmtShort(r.date)}</td>
                    <td className="py-2 pr-2">
                      <Link to={`/round/${r.id}`} className="-my-2.5 block truncate py-2.5 underline decoration-ink/30 underline-offset-2">
                        {r.courseName}
                      </Link>
                    </td>
                    <td className="py-2 text-right font-display text-base tabular-nums">{s.holesPlayed}</td>
                    <td className="py-2 text-right font-display text-lg font-semibold tabular-nums">{s.score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      <Label className="text-center">Records, rounds and practice are kept on this phone only.</Label>
    </Page>
  );
}
