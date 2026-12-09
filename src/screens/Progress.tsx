import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { STAGES, gateStatus } from '../domain/stages';
import { FOCUS_LABEL, LEAK_WINDOW, rankLeaks } from '../domain/focus';
import { newestFirst, roundStats } from '../domain/stats';
import { commitmentKept } from '../domain/planner';
import { Card, H2, Page } from '../components/ui';
import { BenchmarkTable } from '../components/BenchmarkTable';
import { ScoreChart } from '../components/ScoreChart';
import { fmtNum, fmtShort, plural } from '../format';

export default function Progress() {
  const profile = useLiveQuery(() => db.profile.get('me'));
  const rounds = useLiveQuery(() => db.rounds.toArray(), []);
  const practice = useLiveQuery(() => db.practice.toArray(), []);
  const plans = useLiveQuery(() => db.plans.toArray(), []);
  if (!profile || !rounds || !practice || !plans) return null;

  const stage = STAGES[profile.stageReached - 1];
  const recent = newestFirst(rounds).slice(0, LEAK_WINDOW);
  const leaks = rankLeaks(rounds, profile.stageReached);
  const gate = gateStatus(rounds, profile.stageReached);
  const maxLeak = Math.max(1, ...leaks.map((l) => Math.max(l.actual, l.target)));
  const last28 = new Date(Date.now() - 28 * 864e5).toISOString().slice(0, 10);
  const minutes28 = practice.filter((p) => p.date >= last28).reduce((t, p) => t + p.minutes, 0);
  const kept = commitmentKept(plans);

  return (
    <Page title="Progress">
      <Card>
        <H2>The ladder</H2>
        <ol className="space-y-2">
          {STAGES.map((s) => {
            const state = s.id < stage.id ? 'done' : s.id === stage.id ? 'now' : 'next';
            return (
              <li key={s.id} className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold ${
                    state === 'done' ? 'bg-fairway-700 text-white' : state === 'now' ? 'bg-yellow-300 text-stone-900' : 'bg-stone-100 text-stone-500'
                  }`}
                >
                  {state === 'done' ? '✓' : s.id}
                </span>
                <span>
                  <span className={`block font-semibold ${state === 'next' ? 'text-stone-500' : ''}`}>{s.name}</span>
                  {state === 'now' && (
                    <span className="text-sm text-stone-600">
                      {gate.under} of your last {plural(gate.window.length, 'full round')} under {s.target}. {gate.needed} of 5 needed to move up.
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

      <Card>
        <BenchmarkTable rounds={recent} stage={stage.id} caption={`Average of your last ${plural(recent.length, 'round')} against the ${stage.name} targets`} />
      </Card>

      {leaks.length > 0 && (
        <Card>
          <H2>Shots lost per round, by area</H2>
          <p className="mb-2 text-sm text-stone-600">Bar = you (last {plural(recent.length, 'round')}). Line = fine at this stage.</p>
          <ul className="space-y-3">
            {leaks.map((l) => (
              <li key={l.area}>
                <div className="flex justify-between text-sm">
                  <span>{FOCUS_LABEL[l.area]}</span>
                  <span className="font-semibold tabular-nums">
                    {fmtNum(l.actual)} <span className="font-normal text-stone-500">/ {l.target}</span>
                  </span>
                </div>
                <div className="relative mt-1 h-3 rounded-full bg-stone-100" aria-hidden>
                  <div
                    className={`h-3 rounded-full ${l.gap > 0 ? 'bg-amber-500' : 'bg-fairway-600'}`}
                    style={{ width: `${(l.actual / maxLeak) * 100}%` }}
                  />
                  <div className="absolute top-[-3px] h-[18px] w-0.5 bg-stone-800" style={{ left: `${(l.target / maxLeak) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <H2>Practice</H2>
        <p className="text-stone-700">
          Last 4 weeks: <strong>{minutes28} min</strong> over {plural(practice.filter((p) => p.date >= last28).length, 'session')}.
        </p>
        {kept !== null && <p className="text-stone-700">Planned sessions done (all weeks): {kept}%</p>}
      </Card>

      <Card>
        <H2>All rounds</H2>
        {rounds.length === 0 ? (
          <p className="text-stone-500">No rounds yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-stone-500">
                <th className="py-1 font-medium">Date</th>
                <th className="py-1 font-medium">Course</th>
                <th className="py-1 text-right font-medium">Holes</th>
                <th className="py-1 text-right font-medium">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {newestFirst(rounds).map((r) => {
                const s = roundStats(r);
                return (
                  <tr key={r.id}>
                    <td className="py-2">{fmtShort(r.date)}</td>
                    <td className="py-2">
                      <Link to={`/round/${r.id}`} className="text-fairway-800 underline">
                        {r.courseName}
                      </Link>
                    </td>
                    <td className="py-2 text-right">{s.holesPlayed}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">{s.score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </Page>
  );
}
