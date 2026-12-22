import { useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting } from '../db/db';
import { addDrillToWeek } from '../db/actions';
import type { DeepAnalysis, DeepCoaching, DeepSwing, Profile, SeenNote, SwingClip } from '../domain/types';
import { DRILLS } from '../domain/drills';
import { checkValues } from '../domain/deepMetrics';
import { rankSwings, roughNotes, whatsDifferent } from '../domain/deepChecks';
import { MOMENT_NAMES, keyMoments, type MomentKey } from '../domain/keyMoments';
import { whyNoDeepAnalysis } from '../domain/deepEligibility';
import { RUN_AGAIN_CONFIRM, resultsToShow } from '../domain/deepRuns';
import { BENCHMARK_NOTE, BENCHMARK_SOURCES, BENCHMARKS_RETRIEVED, benchmarkFor } from '../domain/deepBenchmarks';
import { DEEP_COST } from '../ai/reviewMeta';
import { STEPS, type BallPrompt, type RunProgress } from '../ai/deepAnalysis/run';
import { activeRunClipId, answerBall, cancelDeepRun, clearRunStatus, finishDeepRun, runStatus, startDeepRun, subscribe } from '../ai/deepAnalysis/runStore';
import { Button, Card, H2, Label, LinkButton, Page, Pill } from '../components/ui';
import { IconTick } from '../components/icons';
import { DeepTable } from '../components/DeepTable';
import { TimingChart } from '../components/TimingChart';
import { TrackingStills } from '../components/TrackingStills';
import { CoachPlayer, type CoachPlayerHandle } from '../components/CoachPlayer';
import { OlderResults } from '../components/OlderResults';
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
  const hasKey = useLiveQuery(async () => !!(await getSetting('anthropicApiKey')), []);

  const running = status?.kind === 'running' || status?.kind === 'ball';
  // A run that ends is shown from the top. In a page that was reloaded, the browser goes back to where
  // Run again was tapped instead, among the earlier results and past the note that the new ones aren't ready.
  const wasRunning = useRef(running);
  useLayoutEffect(() => {
    if (wasRunning.current && !running) window.scrollTo(0, 0);
    wasRunning.current = running;
  }, [running]);

  if (clip === undefined || profile === undefined || analysis === undefined) return <Page title="Deep analysis">Loading…</Page>;
  if (!clip || !profile) return <Page title="Deep analysis">Swing not found.</Page>;

  // A new run that Claude hasn't finished waits, and the results it will replace stay on the page (deepRuns.ts).
  const shown = analysis && resultsToShow(analysis);
  const newRunWaiting = shown !== analysis;
  // "Run again" only: the first run starts on the swing's page, which asks "Filmed in slow motion?" (spec 5.5).
  // A clip with an analysis has had its No.
  const canRunAgain = !!analysis && whyNoDeepAnalysis({ kind: clip.kind, angle: clip.angle, slowMotion: false, heightCm: profile.heightCm }) === null;
  function run() {
    if (!clip?.id || !profile?.heightCm) return;
    // spec "User flow" 4: a clip keeps its latest analysis; running again replaces it after a confirm.
    if (analysis && !confirm(RUN_AGAIN_CONFIRM)) return;
    clearRunStatus(clipId);
    startDeepRun({ clip: { ...clip, id: clip.id }, heightCm: profile.heightCm, handedness: profile.handedness, stage: profile.stageReached });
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

      {!running && analysis && newRunWaiting && clip.id !== undefined && <NewRunWaiting clip={{ ...clip, id: clip.id }} profile={profile} analysis={analysis} />}
      {!running && shown && <Results key={shown.id} clip={clip} profile={profile} analysis={shown} canFinish={!newRunWaiting} />}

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
          <Button variant="secondary" className="w-full flex-col gap-0!" onClick={run} disabled={runningClip !== null}>
            <span>Run again</span>
            {hasKey && <span className="text-sm font-normal normal-case tracking-normal">{DEEP_COST.bothSteps}</span>}
          </Button>
          <OlderResults analysis={analysis} />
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
      <p className="mt-1 text-sm text-pencil">This can take a few minutes. Keep Circled open; your video stays on this phone.</p>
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

/**
 * Upgrade design: a new run that stopped before Claude finished (the spend limit, no signal). It says
 * why and offers to finish it; the results it will replace stay below until then.
 */
function NewRunWaiting({ clip, profile, analysis }: { clip: SwingClip & { id: number }; profile: Profile; analysis: DeepAnalysis }) {
  // Both steps often stop for the same reason, so each reason is said once.
  const reasons = new Set([analysis.club, analysis.coach].flatMap((s) => (s.status === 'pending' && s.message ? [s.message] : [])));
  return (
    <Card tone="box">
      <H2>Your new run isn’t finished</H2>
      <p>Claude still has work to do on it. Your earlier results are below, and they stay until the new ones are ready.</p>
      {[...reasons].map((r) => (
        <p key={r} role="alert" className="mt-2 text-mark">
          {r}
        </p>
      ))}
      {analysis.costCents > 0 && <p className="mt-2 text-sm text-pencil">Claude has cost about US{analysis.costCents}¢ for the new run so far.</p>}
      <FinishWhenOnline clip={clip} profile={profile} analysis={analysis} />
    </Card>
  );
}

function Results({ clip, profile, analysis, canFinish }: { clip: SwingClip; profile: Profile; analysis: DeepAnalysis; canFinish: boolean }) {
  const ranks = rankSwings(analysis.swings.map((s) => ({ values: checkValues(s.metrics), checks: s.checks })));
  // The Claude steps look at this swing (spec 6.9), and the page opens on it.
  const best = ranks?.best ?? 0;
  const [picked, setPicked] = useState(best);
  const index = Math.min(picked, analysis.swings.length - 1);
  const swing = analysis.swings[index];
  const notes = roughNotes(swing);
  const several = analysis.swings.length > 1;
  const player = useRef<CoachPlayerHandle>(null);
  const showMoment = (moment: MomentKey) => {
    const frame = keyMoments(swing).find((m) => m.key === moment)?.frame;
    if (frame !== undefined) player.current?.showFrame(frame);
  };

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
          <CoachPlayer key={index} ref={player} blob={clip.blob} analysis={analysis} swing={swing} swingNumber={index + 1} />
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
        <H2>Your coaching</H2>
        {analysis.coaching &&
          (index === best ? (
            <CoachingText coaching={analysis.coaching} onShowMoment={showMoment} />
          ) : (
            <p className="mb-2">Your coaching is for your best swing, swing {best + 1}. Pick it above to read it.</p>
          ))}
        <ClaudeSteps analysis={analysis} swing={swing} bestNumber={best + 1} />
        {canFinish && clip.id !== undefined && <FinishWhenOnline clip={{ ...clip, id: clip.id }} profile={profile} analysis={analysis} />}
      </section>

      {/* spec "User flow" 3.8: the report page has Save report as PDF; this opens it. */}
      <section>
        <LinkButton to={`/swing/${clip.id}/analysis/report`} variant="secondary" className="w-full flex-col gap-0!">
          <span>Your player report</span>
          <span className="text-sm font-normal normal-case tracking-normal">One A4 page to save as a PDF</span>
        </LinkButton>
      </section>

      <Sources analysis={analysis} profile={profile} swingIndex={index} />
    </>
  );
}

/**
 * spec "User flow" 3.6–3.7 and spec 10: the coaching as Claude wrote it, shown only once the code
 * checked it against the numbers (validateCoaching).
 */
function CoachingText({ coaching, onShowMoment }: { coaching: DeepCoaching; onShowMoment: (moment: MomentKey) => void }) {
  const { strongPoints, mainFix, drills, howToCheck, seen, styleMatch } = coaching;
  return (
    <div className="space-y-4">
      <div>
        <Label>What you do well</Label>
        <ul className="mt-1 space-y-2">
          {strongPoints.map((p) => (
            <li key={p.checkKey} className="flex gap-2.5">
              <IconTick className="mt-0.5 shrink-0 text-xl text-course" />
              <span>
                <span className="sr-only">Passed: </span>
                <span className="font-semibold">{p.title}</span>
                <span className="block">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-l-[3px] border-highlight pl-3">
        <Label className="text-course">Your one fix</Label>
        <p className="font-display text-xl font-semibold uppercase leading-tight tracking-wide">{mainFix.title}</p>
        <p className="mt-1">{mainFix.text}</p>
        <p className="mt-1 text-sm text-pencil">From the check “{benchmarkFor(mainFix.checkKey).label}”.</p>
      </div>
      <div>
        <Label>Drills for next week</Label>
        <ol className="mt-1 space-y-3">
          {drills.map((d, i) => (
            <DrillItem key={`${i}-${d.name}`} drill={d} number={i + 1} />
          ))}
        </ol>
      </div>
      <div>
        <Label>How to tell it’s working</Label>
        <p className="mt-1">{howToCheck}</p>
      </div>
      {seen && <WhatClaudeSaw notes={seen} onShowMoment={onShowMoment} />}
      <div>
        <Label>Style match</Label>
        {styleMatch.player.toLowerCase() === 'none' ? (
          <p className="mt-1">No tour player’s swing is a clear match by these numbers.</p>
        ) : (
          <p className="mt-1">
            <span className="font-semibold">{styleMatch.player}</span>. {styleMatch.why}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Upgrade design: what Claude noticed in the stills of the key moments that the nine checks don't measure.
 * It's marked as seen, not measured, and each note leads to its moment, so the golfer can judge it too.
 */
function WhatClaudeSaw({ notes, onShowMoment }: { notes: SeenNote[]; onShowMoment: (moment: MomentKey) => void }) {
  return (
    <div>
      <Label>What Claude saw</Label>
      {notes.length === 0 ? (
        <p className="mt-1">Claude looked at pictures of your swing and had nothing to add to the checks.</p>
      ) : (
        <>
          <p className="text-sm text-pencil">Seen in pictures of your swing, not measured.</p>
          <ul className="mt-2 space-y-3">
            {notes.map((n, i) => (
              <li key={`${i}-${n.title}`}>
                <Pill tone={n.kind === 'good' ? 'course' : 'ink'}>{n.kind === 'good' ? 'Keep it' : 'Later, after your one fix'}</Pill>
                <p className="mt-1 font-semibold">{n.title}</p>
                <p>{n.text}</p>
                <Button variant="ghost" className="min-h-11! px-0!" onClick={() => onShowMoment(n.moment)}>
                  Show me: {MOMENT_NAMES[n.moment]}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** spec "User flow" 3.6: a drill, with Add to this week when it's one of the app's library drills. */
function DrillItem({ drill, number }: { drill: DeepCoaching['drills'][number]; number: number }) {
  const lib = DRILLS.find((d) => d.id === drill.libraryDrillId);
  const [added, setAdded] = useState(false);
  return (
    <li className="flex gap-3">
      <span className="w-4 shrink-0 font-display text-lg font-bold leading-snug text-mark">{number}</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{drill.name}</p>
        <p>{drill.how}</p>
        <p className="text-sm text-pencil">{drill.reps}</p>
        {lib && (
          <Button
            variant="secondary"
            className="mt-2 w-full"
            disabled={added}
            onClick={async () => {
              await addDrillToWeek(lib.id);
              setAdded(true);
            }}
          >
            {added ? (
              <>
                <IconTick className="text-xl" /> Added “{lib.name}” to this week
              </>
            ) : (
              `Add to this week: “${lib.name}”`
            )}
          </Button>
        )}
      </div>
    </li>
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
  let coachLine: ReactNode = null;
  if (coach.status === 'failed' && coach.message) coachLine = <p>{coach.message}</p>;
  else if (coach.status === 'pending' && coach.message) {
    coachLine = (
      <p role="alert" className="text-mark">
        Writing your coaching didn’t work: {coach.message}
      </p>
    );
  } else if (coach.status === 'pending') coachLine = <p className="text-pencil">Writing your coaching uses Claude. It hasn’t run for this analysis yet.</p>;
  return (
    <div className="mt-3 space-y-1.5">
      {clubLine}
      {coachLine}
      {analysis.costCents > 0 && <p className="text-sm text-pencil">Claude cost about US{analysis.costCents}¢ for this analysis.</p>}
    </div>
  );
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** spec "User flow" 2: run the Claude steps still pending, from the saved swings (no tracking again). */
function FinishWhenOnline({ clip, profile, analysis }: { clip: SwingClip & { id: number }; profile: Profile; analysis: DeepAnalysis }) {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  const hasKey = useLiveQuery(async () => !!(await getSetting('anthropicApiKey')), []);
  const runningClip = useSyncExternalStore(subscribe, activeRunClipId);
  if (analysis.club.status !== 'pending' && analysis.coach.status !== 'pending') return null;
  const why = !online ? 'You’re offline. Connect to the internet first.' : runningClip !== null ? 'Another swing is being analysed. Try again when it’s done.' : null;
  return (
    <div className="mt-3">
      <Button
        className="w-full flex-col gap-0!"
        disabled={!hasKey || why !== null}
        onClick={() => {
          clearRunStatus(clip.id);
          finishDeepRun({ analysis, clip, stage: profile.stageReached });
        }}
      >
        <span>Finish when online</span>
        <span className="text-sm font-normal normal-case tracking-normal">{analysis.club.status === 'pending' ? DEEP_COST.bothSteps : DEEP_COST.coachingOnly}</span>
      </Button>
      {hasKey === false ? (
        <p className="mt-1.5 text-sm">
          Add your Anthropic API key in{' '}
          <Link to="/settings" className="font-semibold text-course underline underline-offset-2">
            Settings
          </Link>{' '}
          first.
        </p>
      ) : (
        <p className="mt-1.5 text-sm text-pencil">{why ?? 'Claude gets still pictures of your swing and its numbers, never the video.'}</p>
      )}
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
