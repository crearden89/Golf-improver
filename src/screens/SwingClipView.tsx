import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting } from '../db/db';
import { addDrillToWeek } from '../db/actions';
import { chooseFocus } from '../domain/focus';
import { describeFlight } from '../domain/handedness';
import { getDrill } from '../domain/drills';
import type { SwingReview } from '../domain/types';
import { DEFAULT_FRAME_COUNT, evenFramesFromVideo, frameFromPhoto, framesFromVideo, type Frame } from '../ai/frames';
import { REVIEW_MODEL, ReviewError, costCents } from '../ai/reviewMeta';
import { Button, LinkButton, Card, H2, Page, Pill } from '../components/ui';
import { ANGLE_LABEL, useObjectUrl } from '../components/media';
import { VideoControls } from '../components/VideoControls';
import { downloadBlob } from '../db/backup';
import { fmtDate } from '../format';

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
      <div className="flex flex-wrap gap-1">
        <Pill>{fmtDate(clip.createdAt)}</Pill>
        <Pill>{ANGLE_LABEL[clip.angle]}</Pill>
        <Pill>{describeFlight(profile.handedness, clip.startDirection, clip.curve)}</Pill>
        {clip.strike !== 'unsure' && <Pill>Strike: {clip.strike}</Pill>}
      </div>
      {clip.note && <p className="text-stone-700">“{clip.note}”</p>}

      <Card className="p-2">
        {url &&
          (clip.kind === 'video' ? (
            <video ref={videoRef} src={url} playsInline muted preload="auto" className="max-h-[60vh] w-full rounded-xl bg-black" />
          ) : (
            <img src={url} alt="Swing" className="max-h-[60vh] w-full rounded-xl bg-black object-contain" />
          ))}
        {clip.kind === 'video' && (
          <div className="mt-2 space-y-2">
            <VideoControls videos={[videoRef]} />
            <div className="rounded-xl bg-stone-50 p-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-stone-700">
                  Mark key moments for the coach ({marks.length}/8). Try {MARK_NAMES.join(', ').toLowerCase()}.
                </p>
                <button type="button" onClick={addMark} className="min-h-11 shrink-0 rounded-xl bg-fairway-100 px-3 text-sm font-semibold text-fairway-900">
                  Mark frame
                </button>
              </div>
              {marks.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {marks.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMarks(marks.filter((x) => x !== m))}
                      className="min-h-11 rounded-full bg-white px-3 text-sm ring-1 ring-stone-300"
                      aria-label={`Remove mark at ${m.toFixed(2)} seconds`}
                    >
                      {m.toFixed(2)}s ✕
                    </button>
                  ))}
                </div>
              )}
              <p className="mt-1 text-xs text-stone-500">
                {marks.length >= 2 ? 'The coach will see your marked frames.' : `No marks? The coach gets ${DEFAULT_FRAME_COUNT} evenly spaced frames.`}
              </p>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <H2>AI coach review</H2>
        {!hasKey ? (
          <p className="text-stone-700">
            Add your Anthropic API key in <Link to="/settings" className="font-semibold text-fairway-800 underline">Settings</Link> to get swing
            reviews.
          </p>
        ) : (
          <>
            <p className="text-sm text-stone-600">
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
              <img key={f.time} src={f.dataUrl} alt={`Frame at ${f.time.toFixed(2)} s`} className="aspect-square w-full rounded object-cover" />
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {error}
          </p>
        )}
      </Card>

      {reviews?.map((r) => <ReviewCard key={r.id} review={r} />)}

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
          if (!confirm('Delete this swing and its reviews?')) return;
          await db.reviews.where('clipId').equals(clip.id!).delete();
          await db.clips.delete(clip.id!);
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
      <div className="flex items-center justify-between">
        <p className="text-sm text-stone-500">{fmtDate(review.createdAt)}</p>
        <Pill tone={r.confidence === 'high' ? 'green' : r.confidence === 'medium' ? 'stone' : 'amber'}>{r.confidence} confidence</Pill>
      </div>
      <p className="mt-1 text-sm font-semibold uppercase tracking-wide text-fairway-700">Main fault</p>
      <p className="text-lg font-bold">{r.primaryFault}</p>
      <p className="text-stone-700">{r.whyItMatters}</p>
      <p className="mt-3 text-sm font-semibold uppercase tracking-wide text-fairway-700">Your one fix</p>
      <p className="text-stone-900">{r.oneFix}</p>
      <p className="mt-3 text-sm font-semibold uppercase tracking-wide text-fairway-700">Drill: {r.drill.name}</p>
      <ol className="list-decimal space-y-1 pl-5 text-stone-800">
        {r.drill.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="mt-1 text-sm text-stone-600">Working when: {r.drill.measure}</p>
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
          {added ? `Added “${lib.name}” to this week ✓` : `Add “${lib.name}” to this week’s plan`}
        </Button>
      )}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-stone-600">What the coach saw</summary>
        <ul className="mt-1 list-disc pl-5 text-stone-700">
          {r.observations.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
        <p className="mt-2 text-stone-700">
          <strong>Film next time:</strong> {r.filmNextTime}
        </p>
        <p className="mt-2 text-xs text-stone-400">
          {review.model || REVIEW_MODEL} · about US{costCents(review.inputTokens, review.outputTokens)}¢
        </p>
      </details>
    </Card>
  );
}
