import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { deleteRound } from '../db/actions';
import { roundStats, pct } from '../domain/stats';
import { getStage } from '../domain/stages';
import { FOCUS_LABEL, leaksForRound } from '../domain/focus';
import type { StageId } from '../domain/types';
import { Button, LinkButton, Card, H2, Page } from '../components/ui';
import { BenchmarkTable } from '../components/BenchmarkTable';
import { fmtDate, fmtNum } from '../format';

export default function RoundView() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const round = useLiveQuery(() => db.rounds.get(Number(id)), [id]);
  const profile = useLiveQuery(() => db.profile.get('me'));
  if (!round || !profile) return <Page title="Round">{round === undefined ? 'Loading…' : 'Round not found.'}</Page>;

  const s = roundStats(round);
  const promoted = params.get('promoted');
  const stage = profile.stageReached;
  const leaks = leaksForRound(s, stage);
  const st = getStage(stage);
  const rows = st.areas.map((a) => ({ area: a, v: leaks[a], t: st.leakTargets[a] })).sort((a, b) => b.v - b.t - (a.v - a.t));

  return (
    <Page title={round.courseName}>
      {promoted && (
        <Card className="bg-yellow-100 ring-1 ring-yellow-300">
          <p className="text-xl font-bold">You’ve moved up to {getStage(Number(promoted) as StageId).name}!</p>
          <p>3 of your last 5 rounds beat the target. Your plan has been updated for the new stage.</p>
        </Card>
      )}
      <Card>
        <p className="text-stone-600">
          {fmtDate(round.date)} · {s.holesPlayed} holes
        </p>
        <p className="text-5xl font-bold tabular-nums">{s.score}</p>
        <p className="text-stone-600">
          {s.score - s.par >= 0 ? '+' : ''}
          {s.score - s.par} to par · {s.putts} putts · fairways {s.fairways}/{s.teeShots} · greens {s.gir}
        </p>
        {round.notes && <p className="mt-2 italic text-stone-700">“{round.notes}”</p>}
      </Card>
      <Card>
        <BenchmarkTable rounds={[round]} stage={stage} caption={`This round against the ${st.name} targets`} />
      </Card>
      <Card>
        <H2>Where the shots went</H2>
        <p className="mb-2 text-sm text-stone-600">Estimated shots lost per 18 holes, against what’s fine at your stage.</p>
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.area} className="flex justify-between gap-2">
              <span>{FOCUS_LABEL[r.area]}</span>
              <span className={`font-semibold tabular-nums ${r.v > r.t ? 'text-amber-700' : 'text-fairway-700'}`}>
                {fmtNum(Math.round(r.v * 10) / 10)} <span className="font-normal text-stone-500">/ {r.t}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-stone-600">
          Up-and-downs {s.upDowns}/{s.upDownChances} · On in one chip {pct(s.chipOnInOne, s.chipHoles) ?? '–'}% · Bunker out first time{' '}
          {s.bunkerOutFirst}/{s.bunkerHoles}
        </p>
      </Card>
      <Card>
        <H2>Scorecard</H2>
        {[round.holes.slice(0, 9), round.holes.slice(9)].filter((g) => g.length).map((g, gi) => (
          <table key={gi} className="mb-3 w-full table-fixed text-center text-sm tabular-nums">
            <thead>
              <tr className="text-stone-500">
                <th className="w-12 text-left font-medium">Hole</th>
                {g.map((h) => (
                  <th key={h.hole} className="font-medium">
                    {h.hole}
                  </th>
                ))}
                <th className="w-10 font-medium">{gi === 0 && round.holes.length === 18 ? 'Out' : round.holes.length === 18 ? 'In' : 'Tot'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th className="text-left font-medium text-stone-500">Par</th>
                {g.map((h) => (
                  <td key={h.hole}>{h.par}</td>
                ))}
                <td className="text-stone-500">{g.reduce((t, h) => t + h.par, 0)}</td>
              </tr>
              <tr className="font-bold">
                <th className="text-left font-medium text-stone-500">Score</th>
                {g.map((h) => (
                  <td key={h.hole} className={h.strokes - h.par >= 3 ? 'text-red-700' : h.strokes <= h.par ? 'text-fairway-700' : ''}>
                    {h.strokes}
                  </td>
                ))}
                <td>{g.reduce((t, h) => t + h.strokes, 0)}</td>
              </tr>
              <tr>
                <th className="text-left font-medium text-stone-500">Putts</th>
                {g.map((h) => (
                  <td key={h.hole}>{h.putts}</td>
                ))}
                <td className="text-stone-500">{g.reduce((t, h) => t + h.putts, 0)}</td>
              </tr>
            </tbody>
          </table>
        ))}
      </Card>
      <LinkButton to="/" className="w-full">See this week’s plan</LinkButton>
      <Button
        variant="danger"
        className="w-full"
        onClick={async () => {
          if (confirm('Delete this round?')) {
            await deleteRound(round.id!);
            navigate('/round');
          }
        }}
      >
        Delete round
      </Button>
    </Page>
  );
}
