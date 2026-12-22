import { useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting } from '../db/db';
import { addDrillToWeek, deleteClip } from '../db/actions';
import { chooseFocus } from '../domain/focus';
import { describeFlight } from '../domain/handedness';
import { getDrill } from '../domain/drills';
import type { Profile, SwingClip, SwingReview } from '../domain/types';
import { parseHeightCm, whyNoDeepAnalysis } from '../domain/deepEligibility';
import { RUN_AGAIN_CONFIRM, resultsToShow } from '../domain/deepRuns';
import { activeRunClipId, clearRunStatus, runStatus, startDeepRun, subscribe } from '../ai/deepAnalysis/runStore';
import { DEFAULT_FRAME_COUNT, evenFramesFromVideo, frameFromPhoto, framesFromVideo, type Frame } from '../ai/frames';
import { DEEP_COST, REVIEW_MODEL, ReviewError, costCents } from '../ai/reviewMeta';
import { Button, LinkButton, Card, H2, Label, Page, Pill, Segmented, inputClass } from '../components/ui';
import { IconCross, IconTick } from '../components/icons';
import { ANGLE_LABEL, useObjectUrl } from '../components/media';
import { VideoControls } from '../components/VideoControls';
import { OlderResults } from '../components/OlderResults';
import { downloadBlob } from '../db/backup';
import { fmtDate, plural } from '../format';

const MARK_NAMES = ['Address', 'Top', 'Impact', 'Finish'];

export default function SwingClipView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const clip = useLiveQuery(() => db.clips.get(Number(id)), [id]);
  const profile = useLiveQuery(() => db.profile.get('me'));
  const rounds = useLiveQuery(() => db.rounds.toArray(), []);
  const reviews = useLiveQuery(() => db.reviews.where('clipId').equals(Number(id)).reverse().sortBy('createdAt'), [id]);
  const hasKey = useLiveQuery(async () => !!(await getSetting('anthropicApiKey')), []);
  const url = useObjectUrl(clip?.blob);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [marks, setMarks] = useState<number[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Frame[]>([]);

  if (!clip || !profile || !rounds) return <Page title="Swing">{clip === undefined ? 'Loading…' : 'Swing not found.'}</Page>;

  const focus = chooseFocus(rounds, profile.stageReached, profile.selfReportedLeak).primary;

  async function getFrames(): Promise<Frame[]> {
    if (!clip) return [];
    if (clip.kind === 'photo') return [await frameFromPhoto(clip.blob)];
    if (marks.length >= 2) return framesFromVideo(clip.blob, [...marks].sort((a, b) => a - b));
    const dur = videoRef.current?.duration || 0;
    return evenFramesFromVideo(clip.blob, 0, dur, DEFAULT_FRAME_COUNT);
  }

  async function review() {
    setError('');
    const key = await getSetting('anthropicApiKey');
    if (!key || !clip || !profile) return;
    if (!navigator.onLine) {
      setError('You’re offline. Swing reviews need an internet connection. Everything else works offline.');
      return;
    }
    try {
      setBusy('Picking frames…');
      const frames = await getFrames();
      setPreview(frames);
      setBusy('The coach is looking at your swing… (usually 20–60 seconds)');
      const { runSwingReview } = await import('../ai/swingReview');
      const r = await runSwingReview(key, clip, frames, { handedness: profile.handedness, stage: profile.stageReached, focus });
      await db.reviews.add({ clipId: clip.id!, createdAt: new Date().toISOString(), ...r });
    } catch (e) {
      setError(e instanceof ReviewError ? e.message : `Something went wrong: ${(e as Error).message}`);
    } finally {
      setBusy('');
    }
  }

  function addMark() {
    const t = videoRef.current?.currentTime ?? 0;
    setMarks((m) => (m.length >= 8 || m.some((x) => Math.abs(x - t) < 0.02) ? m : [...m, Math.round(t * 1000) / 1000].sort((a, b) => a - b)));
  }

  return (
    <Page title={`${clip.club}`}>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          <Pill>{fmtDate(clip.createdAt)}</Pill>
          <Pill>{ANGLE_LABEL[clip.angle]}</Pill>
          {clip.strike !== 'unsure' && <Pill>Strike: {clip.strike}</Pill>}
        </div>
        <p className="text-pencil">{describeFlight(profile.handedness, clip.startDirection, clip.curve)}</p>
        {clip.note && <p className="-rotate-1 font-hand text-2xl leading-tight text-pencil">“{clip.note}”</p>}
      </div>

      <Card tone="box" className="p-1.5!">
        {url &&
          (clip.kind === 'video' ? (
            <video ref={videoRef} src={url} playsInline muted preload="auto" className="max-h-[60vh] w-full rounded-[2px] bg-ink" />
          ) : (
            <img src={url} alt="Swing" className="max-h-[60vh] w-full rounded-[2px] bg-ink object-contain" />
          ))}
        {clip.kind === 'video' && (
          <div className="space-y-3 p-1.5 pt-2">
            <VideoControls videos={[videoRef]} />
            <div className="border-t border-ink/25 pt-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm">
                  Mark key moments for the coach ({marks.length} of 8). Try {MARK_NAMES.join(', ').toLowerCase()}.
                </p>
                <Button variant="secondary" onClick={addMark} className="min-h-11 shrink-0 px-3 text-base">
                  Mark frame
                </Button>
              </div>
              {marks.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {marks.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMarks(marks.filter((x) => x !== m))}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-[4px] border-[1.5px] border-rule-strong bg-paper-light px-2.5 font-display text-base font-semibold tabular-nums active:bg-paper-deep"
                      aria-label={`Remove mark at ${m.toFixed(2)} seconds`}
                    >
                      {m.toFixed(2)} s <IconCross className="text-mark" />
                    </button>
                  ))}
                </div>
              )}
              <p className="mt-1.5 text-sm text-pencil">
                {marks.length >= 2 ? 'The coach will see your marked frames.' : `No marks? The coach gets ${DEFAULT_FRAME_COUNT} evenly spaced frames.`}
              </p>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <H2>AI coach review</H2>
        {!hasKey ? (
          <p>
            Add your Anthropic API key in{' '}
            <Link to="/settings" className="font-semibold text-course underline underline-offset-2">
              Settings
            </Link>{' '}
            to get swing reviews.
          </p>
        ) : (
          <>
            <p className="text-sm text-pencil">
              Sends {clip.kind === 'video' ? `${marks.length >= 2 ? marks.length : DEFAULT_FRAME_COUNT} still frames` : 'the photo'} (not the
              video) to Claude. Costs about 5–10 US cents per review.
            </p>
            <Button className="mt-2 w-full" onClick={review} disabled={!!busy}>
              {busy || 'Ask the coach'}
            </Button>
          </>
        )}
        {busy && preview.length > 0 && (
          <div className="mt-2 grid grid-cols-4 gap-1">
            {preview.map((f) => (
              <img key={f.time} src={f.dataUrl} alt={`Frame at ${f.time.toFixed(2)} s`} className="aspect-square w-full rounded-[2px] object-cover" />
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-mark">
            {error}
          </p>
        )}
      </Card>

      {reviews?.map((r) => <ReviewCard key={r.id} review={r} />)}

      {clip.id !== undefined && <DeepAnalysisCard clip={{ ...clip, id: clip.id }} profile={profile} hasKey={!!hasKey} />}

      <div className="grid grid-cols-2 gap-2">
        <LinkButton to={`/swing/compare?a=${clip.id}`} variant="secondary" className="w-full">Compare</LinkButton>
        <Button variant="secondary" onClick={() => downloadBlob(`swing-${clip.id}.${clip.mimeType.split('/')[1]?.split(';')[0] || 'mp4'}`, clip.blob)}>
          Download
        </Button>
      </div>
      <Button
        variant="danger"
        className="w-full"
        onClick={async () => {
          if (!confirm('Delete this swing, its reviews and its deep analysis?')) return;
          await deleteClip(clip.id!);
          navigate('/swing');
        }}
      >
        Delete swing
      </Button>
    </Page>
  );
}

function ReviewCard({ review }: { review: SwingReview }) {
  const r = review.result;
  const lib = r.libraryDrillId && r.libraryDrillId !== 'none' ? getDrill(r.libraryDrillId) : undefined;
  const [added, setAdded] = useState(false);
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <H2 className="mb-0!">Coach’s review</H2>
        <Pill tone={r.confidence === 'high' ? 'course' : r.confidence === 'medium' ? 'ink' : 'mark'}>{r.confidence} confidence</Pill>
      </div>
      <Label>{fmtDate(review.createdAt)}</Label>
      <Label className="mt-3">Main fault</Label>
      <p className="font-display text-2xl font-bold leading-tight">{r.primaryFault}</p>
      <p className="mt-1">{r.whyItMatters}</p>
      <div className="mt-3 border-l-[3px] border-highlight pl-3">
        <Label className="text-course">Your one fix</Label>
        <p className="text-lg leading-snug">{r.oneFix}</p>
      </div>
      <Label className="mt-3">Drill: {r.drill.name}</Label>
      <ol className="mt-1 space-y-1.5">
        {r.drill.steps.map((s, i) => (
          <li key={s} className="flex gap-3">
            <span className="w-4 shrink-0 font-display text-lg font-bold leading-snug text-mark">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
      <p className="mt-1.5 text-sm text-pencil">Working when: {r.drill.measure}</p>
      {lib && (
        <Button
          variant="secondary"
          className="mt-3 w-full"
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
            `Add “${lib.name}” to this week’s plan`
          )}
        </Button>
      )}
      <details className="mt-3 text-sm">
        <summary className="caps min-h-11 cursor-pointer text-[0.85rem] text-pencil">What the coach saw</summary>
        <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-pencil">
          {r.observations.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
        <p className="mt-2">
          <strong>Film next time:</strong> {r.filmNextTime}
        </p>
        <p className="mt-2 text-pencil">
          {review.model || REVIEW_MODEL} · about US{costCents(review.inputTokens, review.outputTokens)}¢
        </p>
      </details>
    </Card>
  );
}

/**
 * spec "User flow" 1: the Deep analysis card. The run starts here, because this is where the golfer
 * says whether the clip is slow motion (spec 5.5) and gives their height (spec 5.1).
 */
function DeepAnalysisCard({ clip, profile, hasKey }: { clip: SwingClip & { id: number }; profile: Profile; hasKey: boolean }) {
  const navigate = useNavigate();
  const analysis = useLiveQuery(() => db.analyses.where('clipId').equals(clip.id).first().then((a) => a ?? null), [clip.id]);
  const status = useSyncExternalStore(subscribe, () => runStatus(clip.id));
  const runningClip = useSyncExternalStore(subscribe, activeRunClipId);
  const [slowMotion, setSlowMotion] = useState<'no' | 'yes'>('no');
  const [changingHeight, setChangingHeight] = useState(false);
  const [heightText, setHeightText] = useState('');
  const heightCm = profile.heightCm;
  const typedCm = parseHeightCm(heightText);
  const why = whyNoDeepAnalysis({ kind: clip.kind, angle: clip.angle, slowMotion: slowMotion === 'yes', heightCm });
  const usable = clip.kind === 'video' && clip.angle === 'downTheLine';
  const askHeight = usable && (heightCm === undefined || changingHeight);
  const busyElsewhere = runningClip !== null && runningClip !== clip.id;

  async function saveHeight() {
    if (typedCm === null) return;
    await db.profile.update('me', { heightCm: typedCm });
    setChangingHeight(false);
    setHeightText('');
  }

  function run() {
    if (why || heightCm === undefined) return;
    // spec "User flow" 4: a clip keeps its latest analysis; running again replaces it after a confirm.
    if (analysis && !confirm(RUN_AGAIN_CONFIRM)) return;
    clearRunStatus(clip.id);
    if (startDeepRun({ clip, heightCm, handedness: profile.handedness, stage: profile.stageReached })) navigate(`/swing/${clip.id}/analysis`);
  }

  // The same results as the page behind See results: the earlier ones while a new run waits for Claude (deepRuns.ts).
  const shown = analysis && resultsToShow(analysis);
  const best = shown ? Math.max(...shown.swings.map((s) => s.score)) : 0;

  return (
    <Card>
      <H2>Deep analysis</H2>
      <p className="text-sm text-pencil">
        Tracks your body on this phone, measures your swing and checks it against the pros. Claude gets about 50 still pictures and the numbers, never the video.
      </p>

      {shown && (
        <div className="mt-2 flex items-center justify-between gap-2 border-y border-ink/25 py-1.5">
          <p className="text-sm">
            Last run {fmtDate(shown.createdAt)}:{' '}
            <strong className="tabular-nums">
              {shown.swings.length > 1 ? `${plural(shown.swings.length, 'swing')}, best ${best}/9` : `${best}/9 checks passed`}
            </strong>
            {shown !== analysis && <span className="block">Your new run isn’t finished. Open the results to finish it.</span>}
          </p>
          <Link to={`/swing/${clip.id}/analysis`} className="inline-flex min-h-11 shrink-0 items-center font-semibold text-course underline underline-offset-2">
            See results
          </Link>
        </div>
      )}

      {runningClip === clip.id ? (
        <div className="mt-2">
          <p className="font-semibold">Being analysed now.</p>
          <LinkButton to={`/swing/${clip.id}/analysis`} className="mt-2 w-full">
            See how it’s going
          </LinkButton>
        </div>
      ) : (
        <>
          {usable && (
            <div className="mt-2">
              <Segmented
                label="Filmed in slow motion?"
                cols={2}
                value={slowMotion}
                onChange={setSlowMotion}
                options={[
                  { value: 'no', label: 'No' },
                  { value: 'yes', label: 'Yes' },
                ]}
              />
            </div>
          )}

          {askHeight ? (
            <div className="py-1.5">
              <label htmlFor="deep-height" className="mb-1 block text-ink">
                Your height in cm
              </label>
              <div className="flex gap-2">
                <input
                  id="deep-height"
                  className={`${inputClass} font-display text-2xl`}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  placeholder="e.g. 175"
                  aria-describedby="deep-height-hint"
                  value={heightText}
                  onChange={(e) => setHeightText(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveHeight();
                  }}
                />
                <Button variant="secondary" className="shrink-0" onClick={() => void saveHeight()} disabled={typedCm === null}>
                  Save
                </Button>
              </div>
              <p id="deep-height-hint" className="mt-1 text-sm text-pencil">
                Whole centimetres, 120 to 220. It lets us measure your swing in centimetres.
              </p>
            </div>
          ) : (
            usable &&
            heightCm !== undefined && (
              <div className="flex items-center justify-between gap-2 py-1">
                <p>
                  Your height: <strong className="tabular-nums">{heightCm} cm</strong>
                </p>
                <Button variant="ghost" className="min-h-11! px-2" onClick={() => setChangingHeight(true)}>
                  Change
                </Button>
              </div>
            )
          )}

          <Button className="mt-2 w-full flex-col gap-0!" onClick={run} disabled={!!why || busyElsewhere}>
            <span>{analysis ? 'Run again' : 'Run deep analysis'}</span>
            {hasKey && <span className="text-sm font-normal normal-case tracking-normal">{DEEP_COST.bothSteps}</span>}
          </Button>
          {!why && analysis && <OlderResults analysis={analysis} />}
          {why && <p className="mt-1.5 text-sm">{why}</p>}
          {!why && busyElsewhere && <p className="mt-1.5 text-sm">Another swing is being analysed. Try again when it’s done.</p>}
          {!why && !hasKey && (
            <p className="mt-1.5 text-sm text-pencil">
              No API key: you still get the measurements. Marking the club and the coaching wait until you add a key in{' '}
              <Link to="/settings" className="font-semibold text-course underline underline-offset-2">
                Settings
              </Link>
              .
            </p>
          )}
        </>
      )}

      {status?.kind === 'error' && runningClip !== clip.id && (
        <p role="alert" className="mt-2 text-sm text-mark">
          {status.message}
        </p>
      )}
    </Card>
  );
}
