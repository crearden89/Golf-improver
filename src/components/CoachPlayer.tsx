import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import type { DeepAnalysis, DeepSwing } from '../domain/types';
import { checkValues } from '../domain/deepMetrics';
import { ballAt, checkRowsAt, clubAt, flashOpacity, liveAt, liveRows, momentTime, nearestFrame, pathOpacity, phaseAt, resultCard, type Phase } from '../domain/deepPlayback';
import { sides } from '../domain/handedness';
import { IconCross, IconTick } from './icons';
import { useObjectUrl } from './media';
import { OVERLAY_COLOURS, drawBallRing, drawBody, drawBurst, drawClubPath, drawLaunchLine, pointsAt, type View } from './overlay';
import { VideoControls } from './VideoControls';

/** The body lines are never thinner than this on screen, so they read on a video shown phone-sized. */
const MIN_LINE_CSS_PX = 2.5;
/** The canvas is drawn at up to 2 device pixels per CSS pixel: sharp enough, and light on memory. */
const MAX_DPR = 2;

/** The phase pill: yellow while the club moves, red at impact, quiet before and after. */
const PHASE_STYLE: Record<Phase, string> = {
  Address: 'bg-paper/15 text-paper',
  Backswing: 'bg-highlight text-ink',
  Top: 'bg-highlight text-ink',
  Downswing: 'bg-highlight text-ink',
  Impact: 'bg-mark text-paper',
  'Follow-through': 'bg-highlight text-ink',
  Finish: 'bg-course-light text-ink',
  Done: 'bg-paper/15 text-paper',
};

/** A little way into a frame's time: at its very start, rounding can leave the frame before on screen. */
const INTO_FRAME = 0.25;

export interface CoachPlayerHandle {
  /** Bring the player into view, stopped at this clip frame. */
  showFrame(frame: number): void;
}

/**
 * spec 11: the coach player. The clip plays with a canvas of the same size on top that draws the
 * tracked body, the club path and the ball for the frame on screen. The dark panel under it gives
 * the phase, the live numbers and the checks as they're judged, as text as well as on the video.
 * It follows one swing: it opens at that swing and "Back to start" returns there.
 */
export function CoachPlayer({
  ref,
  blob,
  analysis,
  swing,
  swingNumber,
}: {
  ref?: Ref<CoachPlayerHandle>;
  blob: Blob;
  analysis: DeepAnalysis;
  swing: DeepSwing;
  swingNumber: number;
}) {
  const url = useObjectUrl(blob);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const { fps, frameSize, handedness } = analysis.inputs;
  const startS = swing.window.startFrame / fps;
  const openAtS = useRef(startS);
  const [t, setT] = useState(startS);

  useImperativeHandle(
    ref,
    () => ({
      showFrame(frame) {
        const video = videoRef.current;
        if (!video) return;
        // Kept as well, for a clip that is still loading: it opens here instead of at the swing's start.
        openAtS.current = (frame + INTO_FRAME) / fps;
        video.pause();
        video.currentTime = openAtS.current;
        const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        playerRef.current?.scrollIntoView({ block: 'start', behavior: lessMotion ? 'auto' : 'smooth' });
        // So a screen reader follows the move too.
        playerRef.current?.focus({ preventScroll: true });
      },
    }),
    [fps],
  );

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!url || !video || !canvas || !ctx) return;
    let stopped = false;
    let lastS = startS;

    const draw = (timeS: number) => {
      lastS = timeS;
      // The canvas matches its box on screen in device pixels, so the lines stay sharp.
      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.clearRect(0, 0, w, h);
      const frameH = frameSize.height;
      const view: View = { scale: w / frameSize.width, dx: 0, dy: 0 };
      const weight = Math.max(1, (MIN_LINE_CSS_PX * dpr) / (7 * (frameH / 1920) * view.scale));
      const frame = nearestFrame(timeS, fps);
      const fade = pathOpacity(timeS, swing.times);
      const ball = ballAt(swing, timeS, fps);
      // As the session's coach video: the club and ball under the body.
      drawClubPath(ctx, clubAt(swing, frame), view, frameH, fade, weight);
      if (ball.ring) drawBallRing(ctx, ball.ring, view, frameH, weight);
      if (ball.burst) drawBurst(ctx, ball.burst.pos, ball.burst.progress, view, frameH, weight);
      drawLaunchLine(ctx, ball.launch, view, frameH, fade, weight);
      drawBody(ctx, pointsAt(swing, frame), handedness, view, frameH, weight);
      setT(timeS);
    };

    // spec 11: draw on each frame the video shows, timed by the frame's own time where the
    // browser gives it. Otherwise follow currentTime on each animation frame while it plays.
    const frameCallbacks = 'requestVideoFrameCallback' in video;
    let handle = 0;
    let raf = 0;
    let drawnSinceSeek = false;
    const onFrame = (_now: number, meta: { mediaTime: number }) => {
      if (stopped) return;
      drawnSinceSeek = true;
      draw(meta.mediaTime);
      handle = video.requestVideoFrameCallback(onFrame);
    };
    const tick = () => {
      if (stopped) return;
      draw(video.currentTime);
      if (!video.paused && !video.ended) raf = requestAnimationFrame(tick);
    };
    if (frameCallbacks) handle = video.requestVideoFrameCallback(onFrame);

    const onPlay = () => {
      if (frameCallbacks) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const onSeeking = () => {
      drawnSinceSeek = false;
    };
    // A frame step while paused: the frame callback usually draws the new frame; if it hasn't, draw from currentTime.
    const onSeeked = () => {
      if (!drawnSinceSeek) draw(video.currentTime);
    };
    // Open at the swing once the clip has loaded. If the analysis changes later (the club path
    // arriving), keep the place and just redraw.
    const onMetadata = () => {
      video.currentTime = openAtS.current;
    };
    video.addEventListener('play', onPlay);
    video.addEventListener('seeking', onSeeking);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('loadedmetadata', onMetadata);
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) draw(video.currentTime);
    const resized = new ResizeObserver(() => draw(lastS));
    resized.observe(canvas);

    return () => {
      stopped = true;
      if (frameCallbacks) video.cancelVideoFrameCallback(handle);
      cancelAnimationFrame(raf);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('seeking', onSeeking);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('loadedmetadata', onMetadata);
      resized.disconnect();
    };
  }, [url, swing, fps, frameSize, handedness, startS]);

  const { leadSide, trailSide } = sides(handedness);
  const live = liveRows(liveAt(swing, t, fps), handedness);
  const atS = momentTime(swing, t, fps);
  const phase = phaseAt(atS, swing.times);
  const checks = checkRowsAt(checkValues(swing.metrics), swing.checks, swing.times, atS);
  const flash = flashOpacity(atS, swing.times);
  const card = resultCard(swingNumber, swing.score, swing.metrics.tempo, swing.times.impact);
  const aspect = frameSize.width / frameSize.height;

  return (
    <div ref={playerRef} role="group" aria-label="Coach player" tabIndex={-1} className="scroll-mt-[calc(env(safe-area-inset-top)+3rem)] space-y-2">
      {/* The video's own shape, never taller than half the screen, so the controls and the panel show under it. */}
      <div className="relative mx-auto overflow-hidden rounded-[2px] bg-ink" style={{ aspectRatio: `${frameSize.width} / ${frameSize.height}`, width: `min(100%, calc(52dvh * ${aspect}))` }}>
        {url && <video ref={videoRef} src={url} playsInline muted preload="auto" className="absolute inset-0 h-full w-full" />}
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Your swing with lines drawn on it: your lead side (${leadSide}) in orange, your trail side (${trailSide}) in light blue, the club path in lime and the ball in red. The numbers are under the video.`}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        {flash > 0 && (
          // spec 11: the result card at the finish. The same facts are in the score and the table, so screen readers skip it.
          <div aria-hidden="true" className="absolute inset-x-2 top-[22%] rounded-[6px] border-2 border-highlight bg-ink/90 px-2.5 py-3 text-center text-paper" style={{ opacity: flash }}>
            <p className="caps text-[0.8rem] text-paper/75">{card[0]}</p>
            <p className="whitespace-nowrap font-display text-2xl font-bold leading-tight">{card[1]}</p>
            <p className="font-semibold text-highlight">
              {/* On a narrow video, break only between "Rhythm 1.9 to 1" and "pro 3 to 1". */}
              {card[2].split(' · ').map((part, i) => (
                <span key={part}>
                  {i > 0 && ' · '}
                  <span className="whitespace-nowrap">{part}</span>
                </span>
              ))}
            </p>
            <p className="text-sm text-paper/80">{card[3]}</p>
          </div>
        )}
      </div>

      <VideoControls videos={[videoRef]} startS={startS} frameS={1 / fps} />

      <div className="rounded-[4px] bg-ink text-paper">
        <div className="flex items-start justify-between gap-2 border-b border-paper/15 px-3 pt-2.5 pb-2">
          <div>
            <p className="font-display text-3xl font-bold leading-none tracking-wide">GOLF</p>
            <p className="mt-1 text-sm text-paper/75">
              Swing {swingNumber} · {handedness === 'left' ? 'left-handed' : 'right-handed'}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-xl font-semibold leading-none tabular-nums">{t.toFixed(2)}&nbsp;s</p>
            <p className={`caps mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[0.8rem] font-semibold ${PHASE_STYLE[phase]}`}>{phase}</p>
          </div>
        </div>

        {/* spec 11: scrolls on its own on a small phone, so the video stays in view. */}
        <div role="region" aria-label="Live numbers and checks" tabIndex={0} className="max-h-[45dvh] overflow-y-auto px-3 pb-3 focus-visible:outline-2 focus-visible:outline-highlight">
          <h3 className="caps mt-2.5 text-[0.75rem] text-paper/65">Live</h3>
          <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1.5">
            {live.map((r) => (
              <div key={r.label} className="min-w-0 border-b border-paper/10 pb-1">
                <dt className="text-[0.8rem] leading-tight text-paper/75">
                  {r.label}
                  {r.rough && <span className="caps ml-1 text-[0.65rem] text-paper/65">rough</span>}
                </dt>
                <dd className="font-display text-xl font-semibold leading-tight tabular-nums">{r.value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-3 flex items-baseline justify-between gap-2">
            <h3 className="caps text-[0.75rem] text-paper/65">Checks</h3>
            {checks.judged > 0 && (
              <p className="caps text-[0.75rem] text-paper/65">
                {checks.good} of {checks.judged} good
              </p>
            )}
          </div>
          <ul className="mt-1 space-y-1.5">
            {checks.rows.map((c) => (
              <li key={c.key} className="flex items-start gap-2.5">
                <CheckMark passed={c.passed} />
                <div className="min-w-0">
                  <p className={`font-semibold leading-snug ${c.passed === null ? 'text-paper/65' : ''}`}>
                    {c.label}
                    {c.rough && <span className="caps ml-1.5 text-[0.65rem] font-normal text-paper/65">rough</span>}
                  </p>
                  <p className={`text-sm leading-snug ${c.passed === null ? 'text-paper/65' : 'text-paper/80'}`}>{c.detail}</p>
                </div>
              </li>
            ))}
          </ul>

          <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-paper/15 pt-2 text-sm text-paper/80" aria-label="What the colours mean">
            <Swatch colour={OVERLAY_COLOURS.lead}>Lead side ({leadSide})</Swatch>
            <Swatch colour={OVERLAY_COLOURS.trail}>Trail side ({trailSide})</Swatch>
            {swing.clubPath && <Swatch colour={OVERLAY_COLOURS.club}>Club path</Swatch>}
            {swing.ball.address && <Swatch className="bg-mark">Ball</Swatch>}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** spec 11: grey until it can be judged, then a drawn tick or cross on a paper disc: shape as well as colour, and words for screen readers. */
function CheckMark({ passed }: { passed: boolean | null }) {
  if (passed === null)
    return (
      <span className="mt-0.5 inline-block size-6 shrink-0 rounded-full border-2 border-paper/45">
        <span className="sr-only">Waiting</span>
      </span>
    );
  return (
    <span className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-paper text-lg ${passed ? 'text-course' : 'text-mark'}`}>
      {passed ? <IconTick /> : <IconCross />}
      <span className="sr-only">{passed ? 'Good' : 'Work on'}</span>
    </span>
  );
}

function Swatch({ colour, className = '', children }: { colour?: string; className?: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden="true" className={`inline-block h-1.5 w-5 shrink-0 rounded-full ${className}`} style={colour ? { background: colour } : undefined} />
      {children}
    </li>
  );
}
