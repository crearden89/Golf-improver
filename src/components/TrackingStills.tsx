import { useEffect, useRef, useState } from 'react';
import type { DeepAnalysis, DeepSwing } from '../domain/types';
import type { Pt } from '../domain/deepMetrics';
import { openVideoFrames } from '../ai/deepAnalysis/video';
import { cropAround, drawBallRing, drawBody, keyStills, pointsAt } from './overlay';

/** Each still is drawn at 360 × 480 (3:4) and shrunk to fit: sharp on a phone screen in a three-across row. */
const OUT_W = 360;
const OUT_H = 480;

/**
 * spec "User flow" 3.2: three stills (set-up, top, impact) with the tracked lines drawn on them, so
 * the golfer can see the tracking was right. The frames are captured again from the clip here
 * (spec 1: they aren't kept). Mount with a key per swing so it redraws when the swing changes.
 */
export function TrackingStills({ blob, analysis, swing }: { blob: Blob; analysis: DeepAnalysis; swing: DeepSwing }) {
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const [state, setState] = useState<'drawing' | 'ready' | 'failed'>('drawing');
  const shots = keyStills(swing);
  const { fps, frameSize, handedness } = analysis.inputs;

  useEffect(() => {
    let cancelled = false;
    const stills = keyStills(swing);
    (async () => {
      const v = await openVideoFrames(blob, fps);
      try {
        const sx = v.width / frameSize.width;
        const ballAt = (frame: number): Pt | null => swing.ball.track[frame - swing.window.startFrame] ?? swing.ball.address;
        // One crop for all three, around the golfer and the ball, so the stills line up.
        const around = stills.flatMap((s) => Object.values(pointsAt(swing, s.frame)));
        if (swing.ball.address) around.push(swing.ball.address);
        const crop = cropAround(
          around.map((p): Pt => [p[0] * sx, p[1] * sx]),
          v.width,
          v.height,
          OUT_W / OUT_H,
        );
        const scale = OUT_W / (crop.x1 - crop.x0);
        const view = { scale: scale * sx, dx: -crop.x0 * scale, dy: -crop.y0 * scale };
        for (const [i, shot] of stills.entries()) {
          const src = await v.frame(shot.frame);
          if (cancelled) return;
          const ctx = canvases.current[i]?.getContext('2d');
          if (!ctx) continue;
          ctx.drawImage(src, crop.x0, crop.y0, crop.x1 - crop.x0, crop.y1 - crop.y0, 0, 0, OUT_W, OUT_H);
          drawBody(ctx, pointsAt(swing, shot.frame), handedness, view, frameSize.height);
          const ball = ballAt(shot.frame);
          if (ball && shot.name !== 'Impact') drawBallRing(ctx, ball, view, frameSize.height);
        }
      } finally {
        v.close();
      }
      if (!cancelled) setState('ready');
    })().catch(() => {
      if (!cancelled) setState('failed');
    });
    return () => {
      cancelled = true;
    };
  }, [blob, swing, fps, frameSize, handedness]);

  return (
    <div>
      <div className="grid grid-cols-3 gap-1.5">
        {shots.map((s, i) => {
          // The same times as the table: impact from the ball (or sound), the others from their frame.
          const t = (s.name === 'Impact' ? swing.times.impact : s.name === 'Top' ? swing.times.top : s.frame / fps).toFixed(2);
          return (
            <figure key={s.name} className="min-w-0">
              <canvas
                ref={(el) => {
                  canvases.current[i] = el;
                }}
                width={OUT_W}
                height={OUT_H}
                role="img"
                aria-label={`${s.name} at ${t} seconds, with the tracked lines drawn on your body`}
                className="block aspect-[3/4] w-full rounded-[2px] bg-ink"
              />
              <figcaption className="mt-1 text-sm leading-tight">
                <span className="font-semibold">{s.name}</span> <span className="text-pencil tabular-nums">· {t} s</span>
              </figcaption>
            </figure>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-1.5 text-sm text-pencil">
        {state === 'drawing' ? 'Drawing the stills…' : state === 'failed' ? 'We couldn’t draw the stills on this phone. The numbers below still stand.' : ''}
      </p>
    </div>
  );
}
