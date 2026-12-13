import { useState, useSyncExternalStore, type MouseEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { DeepAnalysis, DeepSwing, Profile, SwingClip } from '../domain/types';
import { checkValues } from '../domain/deepMetrics';
import { rankSwings, roughNotes, whatsDifferent } from '../domain/deepChecks';
import { whyNoDeepAnalysis } from '../domain/deepEligibility';
import { BENCHMARK_NOTE, BENCHMARK_SOURCES, BENCHMARKS_RETRIEVED } from '../domain/deepBenchmarks';
import { STEPS, type BallPrompt, type RunProgress } from '../ai/deepAnalysis/run';
import { activeRunClipId, answerBall, cancelDeepRun, clearRunStatus, runStatus, startDeepRun, subscribe } from '../ai/deepAnalysis/runStore';
import { Button, Card, H2, Label, Page, Pill } from '../components/ui';
import { IconTick } from '../components/icons';
import { DeepTable } from '../components/DeepTable';
import { TimingChart } from '../components/TimingChart';
import { TrackingStills } from '../components/TrackingStills';
import { CoachPlayer } from '../components/CoachPlayer';
import { fmtDate, fmtShort, plural } from '../format';

/**
 * Deep analysis for one clip (spec "User flow" 2–4): the steps while it runs, then the results.
 * The run itself lives in runStore, so leaving this page doesn't stop it.
 */
export default function SwingAnalysis() {
  const { id } = useParams();
  const clipId = Number(id);
  const clip = useLiveQuery(() => db.clips.get(clipId).then((c) => c ?? null), [clipId]);
  const profile = useLiveQuery(() => db.profile.get('me').then((p) => p ?? null));
  const analysis = useLiveQuery(() => db.analyses.where('clipId').equals(clipId).first().then((a) => a ?? null), [clipId]);
  const status = useSyncExternalStore(subscribe, () => runStatus(clipId));
  const runningClip = useSyncExternalStore(subscribe, activeRunClipId);

  if (clip === undefined || profile === undefined || analysis === undefined) return <Page title="Deep analysis">Loading…</Page>;
  if (!clip || !profile) return <Page title="Deep analysis">Swing not found.</Page>;

  const running = status?.kind === 'running' || status?.kind === 'ball';
  // "Run again" only: the first run starts on the swing's page, which asks "Filmed in slow motion?" (spec 5.5).
  // A clip with an analysis has had its No.
  const canRunAgain = !!analysis && whyNoDeepAnalysis({ kind: clip.kind, angle: clip.angle, slowMotion: false, heightCm: profile.heightCm }) === null;
  function run() {
    if (!clip?.id || !profile?.heightCm) return;
    // spec "User flow" 4: a clip keeps its latest analysis; running again replaces it after a confirm.
    if (analysis && !confirm('Run deep analysis again? This replaces the results you have now.')) return;
    clearRunStatus(clipId);
    startDeepRun({ clip: { ...clip, id: clip.id }, heightCm: profile.heightCm, handedness: profile.handedness });
  }

  return (
    <Page title="Deep analysis">
      <div className="flex flex-wrap items-center gap-1.5">
        <Pill>{clip.club}</Pill>
        <Pill>{fmtDate(clip.createdAt)}</Pill>
        <Link to={`/swing/${clipId}`} className="caps ml-auto inline-flex min-h-11 items-center text-[0.85rem] text-course underline underline-offset-4">
          Back to the swing
        </Link>
      </div>

      {status?.kind === 'running' && <Progress progress={status.progress} />}
      {status?.kind === 'ball' && (
        <>
          <Progress progress={status.progress} />
          <BallTap prompt={status.prompt} />
        </>
      )}
      {status?.kind === 'error' && (
        <p role="alert" className="text-mark">
          {status.message}
        </p>
      )}

      {!running && analysis && <Results key={analysis.id} clip={clip} profile={profile} analysis={analysis} />}

      {!running && !analysis && (
        <Card>
          <p>No deep analysis for this swing yet.</p>
          <p className="mt-1 text-sm text-pencil">
            Start it from the swing’s page:{' '}
            <Link to={`/swing/${clipId}`} className="font-semibold text-course underline underline-offset-2">
              back to the swing
            </Link>
            .
          </p>
        </Card>
      )}

      {!running && canRunAgain && (
        <div>
          <Button variant="secondary" className="w-full" onClick={run} disabled={runningClip !== null}>
            Run again
          </Button>
          {runningClip !== null && runningClip !== clipId && <p className="mt-1.5 text-sm text-pencil">Another swing is being analysed. Try again when it’s done.</p>}
        </div>
      )}
    </Page>
  );
}

/** spec "User flow" 2: the six steps in plain words, with a frame counter and Cancel. */
function Progress({ progress }: { progress: RunProgress }) {
  const current = STEPS.findIndex((s) => s.id === progress.step);
  return (
    <Card tone="box">
      <H2>Working on your swing</H2>
      <ol className="space-y-1.5">
        {STEPS.map((s, i) => {
          const skipped = progress.skipped?.includes(s.id);
          const state = skipped ? 'later' : i < current ? 'done' : i === current ? 'now' : 'waiting';
          return (
            <li key={s.id} className="flex min-h-8 items-center gap-2.5" aria-current={state === 'now' ? 'step' : undefined}>
              <span className="inline-flex w-5 shrink-0 justify-center text-lg" aria-hidden>
                {state === 'done' ? <IconTick className="text-course" /> : state === 'now' ? <span className="h-2.5 w-2.5 rounded-full bg-course" /> : <span className="h-2 w-2 rounded-full border border-pencil" />}
              </span>
              <span className={state === 'now' ? 'font-semibold' : state === 'done' ? '' : 'text-pencil'}>
                {i + 1}. {s.label}
              </span>
              <span className="sr-only">{state === 'done' ? ': done' : state === 'now' ? ': working on it' : state === 'later' ? ': saved for later' : ''}</span>
              {state === 'later' && <span className="ml-auto text-sm text-pencil">Saved for later</span>}
            </li>
          );
        })}
      </ol>
      <p aria-live="polite" className="mt-2 min-h-6 font-display text-lg tabular-nums">
        {progress.total ? `Frame ${progress.done ?? 0} of ${progress.total}` : STEPS[current]?.claude ? 'Waiting for Claude…' : ''}
      </p>
      <p className="mt-1 text-sm text-pencil">Usually 30–90 seconds. Keep Circled open; your video stays on this phone.</p>
      <Button variant="secondary" className="mt-3 w-full" onClick={cancelDeepRun}>
        Cancel
      </Button>
    </Card>
  );
}

/** spec 7: no ball found at address, so the golfer taps it on the address frame (or skips). */
function BallTap({ prompt }: { prompt: BallPrompt }) {
  const tap = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    answerBall([((e.clientX - r.left) / r.width) * prompt.width, ((e.clientY - r.top) / r.height) * prompt.height]);
  };
  return (
    <Card tone="next">
      <H2>Tap your ball</H2>
      <p>We couldn’t find your ball. Tap it on the picture so we can time your swing from it.</p>
      <button type="button" onClick={tap} className="mt-2 block w-full overflow-hidden rounded-[2px] bg-ink" aria-label="Your set-up. Tap where the ball is.">
        <img src={prompt.imageUrl} alt="" className="block w-full" />
      </button>
      <Button variant="secondary" className="mt-3 w-full" onClick={() => answerBall(null)}>
        Skip: no ball
      </Button>
      <p className="mt-1.5 text-sm text-pencil">Skip, and we’ll time the hit from its sound or from your body instead.</p>
    </Card>
  );
}

function Results({ clip, profile, analysis }: { clip: SwingClip; profile: Profile; analysis: DeepAnalysis }) {
  const ranks = rankSwings(analysis.swings.map((s) => ({ values: checkValues(s.metrics), checks: s.checks })));
  const [picked, setPicked] = useState(ranks?.best ?? 0);
  const index = Math.min(picked, analysis.swings.length - 1);
  const swing = analysis.swings[index];
  const notes = roughNotes(swing);
  const several = analysis.swings.length > 1;

  return (
    <>
      <Card tone="next">
        <Label>
          {several ? `Swing ${index + 1} of ${analysis.swings.length}` : 'Your swing'} · {fmtDate(analysis.createdAt)}
        </Label>
        <p className="mt-1 font-display font-bold leading-none tabular-nums">
          <span className="text-6xl">{swing.score}</span>
          <span className="text-3xl text-pencil">/9</span>
          <span className="ml-2 text-xl uppercase tracking-wide">checks passed</span>
        </p>
        {notes.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-pencil marker:text-pencil">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </Card>

      {several && ranks && (
        <section aria-label="Your swings">
          <Label className="mb-1.5">{plural(analysis.swings.length, 'swing')} in this clip</Label>
          <div className="grid gap-1.5">
            {analysis.swings.map((s, i) => (
              <button
                key={s.window.startFrame}
                type="button"
                aria-pressed={i === index}
                onClick={() => setPicked(i)}
                className={`flex min-h-11 items-center justify-between gap-2 rounded-[4px] border-[1.5px] px-3 text-left ${
                  i === index ? 'border-ink bg-ink text-paper' : 'border-rule-strong bg-paper-light/60 active:bg-paper-deep'
                }`}
              >
                <span className="font-display text-lg font-semibold uppercase tracking-wide">
                  Swing {i + 1}
                  {i === ranks.best ? ' · best' : i === ranks.worst ? ' · worst' : ''}
                </span>
                <span className="tabular-nums">
                  {s.score}/9 · rhythm {s.metrics.tempo.toFixed(1)} to 1
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <H2>Tracking check</H2>
        {clip.kind === 'video' && <TrackingStills key={index} blob={clip.blob} analysis={analysis} swing={swing} />}
        <p className="mt-1">Lines in the wrong place? Film again with your whole body in the frame.</p>
      </section>

      {clip.kind === 'video' && (
        <section>
          <H2>Coach player</H2>
          <CoachPlayer key={index} blob={clip.blob} analysis={analysis} swing={swing} swingNumber={index + 1} />
        </section>
      )}

      <section>
        <H2>You against the pros</H2>
        <DeepTable metrics={swing.metrics} checks={swing.checks} caption={`${swing.score} of 9 checks passed`} />
        {several && ranks && <p className="mt-2 font-semibold">{whatsDifferent(checkValues(analysis.swings[ranks.best].metrics), checkValues(analysis.swings[ranks.worst].metrics))}</p>}
      </section>

      <section>
        <H2>Swing time</H2>
        <TimingChart backswingS={swing.metrics.backswingS} downswingS={swing.metrics.downswingS} />
      </section>

      <section>
        <H2>Club path and coaching</H2>
        <ClaudeSteps analysis={analysis} swing={swing} bestNumber={(ranks?.best ?? 0) + 1} />
      </section>

      <Sources analysis={analysis} profile={profile} swingIndex={index} />
    </>
  );
}

/**
 * spec "User flow" 2: what the two Claude steps have done. Claude marks the club on the best swing
 * only (spec 6.9), so another swing points to it.
 */
function ClaudeSteps({ analysis, swing, bestNumber }: { analysis: DeepAnalysis; swing: DeepSwing; bestNumber: number }) {
  const { club, coach } = analysis;
  let clubLine = <p className="text-pencil">Marking the club uses Claude. It hasn’t run for this analysis yet.</p>;
  if (club.status === 'done') {
    clubLine = !swing.clubPath ? (
      <p>Claude marked the club on your best swing, swing {bestNumber}. Pick it above to see the club’s path.</p>
    ) : swing.clubPath.segments.length > 0 ? (
      <p>Claude marked the club on this swing. Its path is the lime line in the coach player.</p>
    ) : (
      <p>Claude couldn’t see the club clearly enough to draw its path on this swing.</p>
    );
  } else if (club.message) {
    clubLine = (
      <p role="alert" className="text-mark">
        Marking the club didn’t work: {club.message}
      </p>
    );
  }
  return (
    <div className="space-y-1.5">
      {clubLine}
      <p className="text-pencil">{coach.status === 'done' ? 'Your coaching is written.' : 'Writing your coaching uses Claude. It hasn’t run for this analysis yet.'}</p>
    </div>
  );
}

/** spec 9: where the numbers come from, with the sources and the date they were looked up. */
function Sources({ analysis, profile, swingIndex }: { analysis: DeepAnalysis; profile: Profile; swingIndex: number }) {
  const swing = analysis.swings[swingIndex];
  const impact = { ball: 'the ball leaving the mat', audio: 'the strike sound', pose: 'your body' }[swing.impactSource];
  const scale = {
    upright: 'you standing up straight after the swing',
    legs: 'the length of your legs',
    both: 'you standing up and your legs, averaged',
  }[swing.scaleMethod];
  return (
    <details className="text-sm">
      <summary className="caps min-h-11 cursor-pointer py-2 text-[0.85rem] text-pencil">Where these numbers come from</summary>
      <div className="space-y-2 pt-1">
        <p>
          We tracked your body on every frame of the swing, on this phone, levelled the picture using the edge of the grass, and measured
          your size on the video from {scale} and your height ({analysis.inputs.heightCm} cm). Impact is timed from {impact}.
        </p>
        <p>Hip turn from a phone video is rough, so it is never the one fix.</p>
        <p>{BENCHMARK_NOTE}</p>
        <p className="text-pencil">Pro and average figures looked up {fmtShort(BENCHMARKS_RETRIEVED)}:</p>
        <ul className="list-disc space-y-1 pl-5 marker:text-pencil">
          {Object.values(BENCHMARK_SOURCES).map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer" className="text-course underline underline-offset-2">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
        <p className="text-pencil">
          {profile.handedness === 'left' ? 'Left-handed' : 'Right-handed'}: lead side in orange, trail side in light blue.
        </p>
      </div>
    </details>
  );
}
