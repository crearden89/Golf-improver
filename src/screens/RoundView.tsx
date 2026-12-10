import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { deleteRound } from '../db/actions';
import { useHandicap } from '../db/useHandicap';
import { roundStats, pct } from '../domain/stats';
import { STAGES, getStage } from '../domain/stages';
import { FOCUS_LABEL, leaksForRound } from '../domain/focus';
import { newHonoursForRound } from '../domain/honours';
import type { HandicapRecord } from '../domain/handicap';
import type { Round } from '../domain/types';
import { Button, LinkButton, Card, H2, Hand, Label, Leader, Page, Pill } from '../components/ui';
import { BenchmarkTable } from '../components/BenchmarkTable';
import { Scorecard, type CardHole } from '../components/Scorecard';
import { IconLaurel } from '../components/icons';
import { fmtDate, fmtNum, plural } from '../format';

/** One round: the score, its scorecard, what it did to the handicap and the honour board, and where the shots went. */
export default function RoundView() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // null = not found; undefined = still loading.
  const round = useLiveQuery(() => db.rounds.get(Number(id)).then((r) => r ?? null), [id]);
  const profile = useLiveQuery(() => db.profile.get('me'));
  const hcp = useHandicap();
  if (round === null) return <Page title="Round">Round not found.</Page>;
  if (!round || !profile) return <Page title="Round">Loading…</Page>;

  const s = roundStats(round);
  const promoted = STAGES.find((x) => x.id === Number(params.get('promoted')));
  const saved = params.get('saved') === '1';
  const st = getStage(profile.stageReached);
  const leaks = leaksForRound(s, profile.stageReached);
  const rows = st.areas.map((a) => ({ area: a, v: leaks[a], t: st.leakTargets[a] })).sort((a, b) => b.v - b.t - (a.v - a.t));
  const detail = hcp?.record.byId[`r${round.id}`];
  const honours = hcp ? newHonoursForRound(hcp.rounds, round.id!) : [];
  const cardHoles: CardHole[] = round.holes.map((h) => ({
    hole: h.hole,
    par: h.par,
    strokes: h.strokes,
    adjusted: detail?.capped.find((c) => c.hole === h.hole)?.to ?? null,
  }));
  const toPar = s.score - s.par;
  const chipPct = pct(s.chipOnInOne, s.chipHoles);
  // Only the short-game counts this round gave a chance at: no "0 of 0".
  const extras = [
    s.upDownChances > 0 ? `Up-and-downs ${s.upDowns} of ${s.upDownChances}` : '',
    chipPct !== null ? `on in one chip ${chipPct}%` : '',
    s.bunkerHoles > 0 ? `bunker out first time ${s.bunkerOutFirst} of ${s.bunkerHoles}` : '',
  ].filter(Boolean);

  return (
    <Page title={round.courseName}>
      {promoted && (
        <Card tone="cover">
          <p className="caps text-[0.8rem] text-gold">Moved up</p>
          <p className="font-display text-3xl font-bold uppercase leading-tight">
            Stage {promoted.id}: {promoted.name}
          </p>
          <p className="mt-1">3 of your last 5 rounds beat the target. Your plan has been updated for the new stage.</p>
        </Card>
      )}

      {honours.length > 0 && (
        <Card tone="box">
          <H2 className="flex items-center gap-2">
            <IconLaurel className="shrink-0 text-2xl text-course" />
            {saved ? 'New on your honour board' : 'On your honour board'}
          </H2>
          {honours.map((h) => (
            <Leader key={h.key} label={h.title} value={h.value} note={h.detail?.toLowerCase()} />
          ))}
          <TextLink to="/progress">See the whole board</TextLink>
        </Card>
      )}

      <Card tone="box">
        <Label>
          {fmtDate(round.date)} · {plural(s.holesPlayed, 'hole')}
        </Label>
        <div className="flex items-end gap-3">
          <p className="font-display text-[5.5rem] font-bold leading-[0.85] tracking-tight">{s.score}</p>
          <p className="pb-1.5 font-display text-2xl font-semibold text-pencil">
            {toPar === 0 ? 'Level par' : `${toPar > 0 ? '+' : '−'}${Math.abs(toPar)} to par`}
          </p>
        </div>
        <div className="mt-3">
          <Leader label="Putts" value={s.putts} note={s.threePutts > 0 ? plural(s.threePutts, 'three-putt') : undefined} />
          <Leader label="Fairways" value={`${s.fairways} of ${s.teeShots}`} />
          <Leader label="Greens in regulation" value={s.gir} />
          <Leader label="Penalty strokes" value={s.penalties} />
        </div>
        {round.notes && (
          <p className="mt-2 text-pencil">
            <Hand>“{round.notes}”</Hand>
          </p>
        )}
      </Card>

      <Card>
        <H2>Scorecard</H2>
        <Scorecard holes={cardHoles} />
        <p className="mt-2 text-sm text-pencil">Circled: under par. Boxed: bogey. Two boxes: double bogey or worse.</p>
      </Card>

      {hcp && <HandicapBox round={round} record={hcp.record} />}

      <Card>
        <H2>Where the shots went</H2>
        <p className="mb-1 text-sm text-pencil">Shots lost per 18 holes, against what’s fine at {st.name}.</p>
        {rows.map((r) => {
          const over = Math.round((r.v - r.t) * 10) / 10;
          return (
            <Leader
              key={r.area}
              label={FOCUS_LABEL[r.area]}
              value={fmtNum(Math.round(r.v * 10) / 10)}
              note={over > 0 ? <span className="text-mark">over by {fmtNum(over)}</span> : `aim ${r.t}`}
            />
          );
        })}
        {extras.length > 0 && <p className="mt-2 text-sm text-pencil">{extras.join(' · ')}</p>}
      </Card>

      <Card>
        <BenchmarkTable rounds={[round]} stage={profile.stageReached} caption={`This round against the ${st.name} targets`} />
      </Card>

      <div className="space-y-2">
        <LinkButton to="/" className="w-full">
          See this week’s plan
        </LinkButton>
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
      </div>
    </Page>
  );
}

/** A plain underlined link with a thumb-sized tap area. */
function TextLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="mt-1 inline-flex min-h-11 items-center text-course underline underline-offset-4">
      {children}
    </Link>
  );
}

/** What this round did to the handicap: the Daily Handicap it was played off, the trims, the differential and whether it counts. */
function HandicapBox({ round, record }: { round: Round; record: HandicapRecord }) {
  const detail = record.byId[`r${round.id}`];
  const head = (
    <div className="mb-2 flex items-center justify-between gap-2">
      <H2 className="mb-0">Handicap</H2>
      <Pill tone="mark" tilt>
        Unofficial
      </Pill>
    </div>
  );

  if (!detail) {
    const partial = round.holes.length !== 9 && round.holes.length !== 18;
    return (
      <Card>
        {head}
        {partial ? (
          <p>Only 9 and 18-hole rounds count towards a handicap.</p>
        ) : (
          <>
            <p>This round counts once {round.courseName} has its Scratch and Slope Ratings.</p>
            <LinkButton to={round.courseId !== undefined ? `/courses/${round.courseId}` : '/courses'} variant="secondary" className="mt-3 w-full">
              Add ratings
            </LinkButton>
          </>
        )}
      </Card>
    );
  }

  const entry = detail.entryId ? record.entries.find((e) => e.id === detail.entryId) : undefined;
  const inLast20 = entry ? record.entries.slice(-20).some((e) => e.id === entry.id) : false;
  const eff = entry ? Math.round((entry.differential + entry.esr) * 10) / 10 : null;
  let verdict: string;
  if (!entry) verdict = 'This 9 waits for another 9 to pair with. Together they make one 18-hole score.';
  else if (record.index === null) verdict = `It counts towards your first handicap: ${plural(record.scoresToFirst, 'more 18-hole score')} needed.`;
  else if (!inLast20) verdict = 'It’s older than your last 20 scores, so it no longer counts.';
  else if (record.counting.includes(entry.id))
    verdict = record.used === 1 ? `It counts: the best of your ${record.considered} scores.` : `It counts: one of the best ${record.used} of your ${record.considered} scores.`;
  else verdict = `It doesn’t count right now: it isn’t among the best ${record.used} of your ${record.considered} scores.`;

  return (
    <Card>
      {head}
      <Leader
        label="Daily Handicap"
        value={detail.dailyHandicap ?? '–'}
        note={detail.dailyHandicap === null ? 'none yet' : undefined}
      />
      <Leader
        label="Adjusted score"
        value={detail.adjusted}
        note={detail.capped.length > 0 ? `${plural(detail.capped.length, 'hole')} trimmed` : undefined}
      />
      {entry && eff !== null && (
        <Leader label="Score Differential" value={eff.toFixed(1)} note={entry.sourceIds.length > 1 ? 'two 9s together' : undefined} />
      )}
      <p className="mt-2">{verdict}</p>
      {detail.capped.length > 0 && (
        <p className="mt-2 text-sm text-pencil">
          The red Hcp row on the scorecard shows holes trimmed to{' '}
          {detail.dailyHandicap === null ? 'par + 5, the cap before you have a handicap.' : 'net double bogey for the handicap.'}
        </p>
      )}
      {entry && entry.exceptional > 0 && (
        <p className="mt-2 text-sm text-pencil">An exceptional score: {entry.exceptional}.0 comes off your last 20 differentials.</p>
      )}
      {detail.approximate && (
        <p className="mt-2 text-sm text-pencil">
          {round.courseName} has no stroke index saved, so the trims are approximate.{' '}
          {round.courseId !== undefined && (
            <Link to={`/courses/${round.courseId}`} className="text-course underline underline-offset-4">
              Add it
            </Link>
          )}
        </p>
      )}
      <TextLink to="/handicap">See your handicap</TextLink>
    </Card>
  );
}
