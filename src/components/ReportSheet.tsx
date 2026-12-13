import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { DeepAnalysis, DeepSwing } from '../domain/types';
import type { Pt } from '../domain/deepMetrics';
import { benchmarkFor } from '../domain/deepBenchmarks';
import { clubAt } from '../domain/deepPlayback';
import { openVideoFrames } from '../ai/deepAnalysis/video';
import { cropAround, drawBody, drawClubPath, pointsAt, type View } from './overlay';
import { reportStillPoints, type ReportModel } from './report';
import { TimingChart } from './TimingChart';
import { IconCross, IconTick } from './icons';

/** spec 12: white lines on the body and the club path in the report's one accent colour. */
const WHITE_LINES = { lead: '#ffffff', trail: '#ffffff', back: '#ffffff' } as const;
/** Each still is drawn at 480 × 672 (5:7): sharp when printed about 5 cm wide. */
const STILL_W = 480;
const STILL_H = 672;
/** The stills print small, so their lines are drawn heavier than on the phone's screen. */
const LINE_WEIGHT = 1.6;

/** The app's highlighter yellow (spec 12: --color-highlight), read from the page so the canvas matches the type. */
function accentColour(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--color-highlight').trim() || '#f6e27a';
}

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[6px] bg-white/[0.06] px-[1.1em] py-[0.9em] ${className}`}>{children}</div>;
}

function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`caps mb-[0.5em] text-[0.8em] tracking-[0.12em] text-highlight ${className}`}>{children}</p>;
}

/** A drawn mark in a circle; the word next to it says the same, so the mark is hidden from screen readers. */
function Mark({ good }: { good: boolean }) {
  return good ? (
    <span aria-hidden className="inline-flex h-[1.35em] w-[1.35em] items-center justify-center rounded-full bg-highlight text-[0.85em] text-[#141c17]">
      <IconTick />
    </span>
  ) : (
    <span aria-hidden className="inline-flex h-[1.35em] w-[1.35em] items-center justify-center rounded-full border border-white/45 text-[0.85em] text-white/70">
      <IconCross />
    </span>
  );
}

/**
 * spec 12: the one-page player report, laid out on an A4 sheet (210 × 297 mm). The page around it
 * scales it to the screen and prints it; the coaching text size comes from the --coach-text
 * variable the page sets, so long coaching still fits on the one page.
 */
export function ReportSheet({
  model,
  blob,
  analysis,
  sheetRef,
  onStills,
}: {
  model: ReportModel;
  blob: Blob;
  analysis: DeepAnalysis;
  sheetRef: RefObject<HTMLElement | null>;
  onStills(state: 'ready' | 'failed'): void;
}) {
  const swing = analysis.swings[model.swingIndex];
  return (
    <article
      ref={sheetRef}
      aria-label="Player report"
      className="report-sheet flex h-[297mm] w-[210mm] flex-col overflow-hidden bg-[#141c17] px-[11mm] pb-[8mm] pt-[10mm] text-[12px] leading-snug text-white"
    >
      <header className="flex items-end justify-between gap-6 border-b border-white/20 pb-[10px]">
        <div className="min-w-0">
          <p className="caps text-[11px] tracking-[0.14em] text-highlight">Player report</p>
          <h2 className="truncate font-display text-[52px] font-bold uppercase leading-[0.95] tracking-tight">{model.title}</h2>
          <p className="mt-[4px] text-[13px] text-white/75">{model.subtitle}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="caps text-[11px] tracking-[0.14em] text-highlight">Score</p>
          <p className="font-display text-[84px] font-bold leading-[0.85] tabular-nums">
            <span className="text-highlight">{model.score}</span>/9
          </p>
          <p className="text-[12px] text-white/75">checks passed</p>
        </div>
      </header>

      <section className="mt-[12px]" aria-labelledby="report-table">
        <h3 id="report-table" className="caps text-[11px] tracking-[0.12em] text-highlight">
          You against the pros
        </h3>
        <table className="mt-[4px] w-full table-fixed text-[11.5px]">
          <thead>
            <tr className="caps text-left text-[9.5px] tracking-[0.1em] text-white/60">
              <th scope="col" className="w-[37%] py-[3px] font-semibold">
                What we checked
              </th>
              <th scope="col" className="w-[17%] py-[3px] font-semibold">
                You
              </th>
              <th scope="col" className="w-[16%] py-[3px] font-semibold">
                Most golfers
              </th>
              <th scope="col" className="w-[15%] py-[3px] font-semibold">
                Pro
              </th>
              <th scope="col" className="w-[15%] py-[3px] font-semibold">
                Result
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.12] border-t border-white/[0.12]">
            {model.rows.map((r) => (
              <tr key={r.key}>
                <td className="py-[4px] pr-2 font-semibold">
                  {r.label}
                  {r.rough && <span className="caps ml-1.5 text-[9px] text-white/55">rough</span>}
                </td>
                <td className="py-[4px] pr-2 font-bold tabular-nums">{r.you}</td>
                <td className="py-[4px] pr-2 text-white/70">{r.average}</td>
                <td className="py-[4px] pr-2 text-white/70">{r.pro}</td>
                <td className="py-[4px]">
                  <span className="inline-flex items-center gap-1.5">
                    <Mark good={r.good} />
                    <span className={r.good ? 'font-semibold text-highlight' : 'text-white/75'}>{r.result}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-[14px] grid grid-cols-[30%_1fr] gap-[12px]">
        <Card className="text-[12px]">
          <Label>Swing time</Label>
          <TimingChart backswingS={model.timing.backswingS} downswingS={model.timing.downswingS} theme="dark" />
        </Card>
        <ReportStills model={model} blob={blob} analysis={analysis} swing={swing} onStills={onStills} />
      </section>

      <section className="mt-[14px] text-[length:var(--coach-text,12px)]">
        {model.coaching.kind === 'ready' ? (
          <Coaching coaching={model.coaching.coaching} />
        ) : (
          <Card>
            <Label>Your coaching</Label>
            <p>{model.coaching.text}</p>
          </Card>
        )}
      </section>

      <footer className="mt-auto border-t border-white/15 pt-[6px] text-[8.5px] leading-[1.45] text-white/60">
        <p>{model.method}</p>
        <p>
          Pro and average figures looked up {model.sourcesDate}:{' '}
          {model.sources.map((s, i) => (
            <span key={s.url}>
              {i > 0 && ' · '}
              <a href={s.url} className="underline decoration-white/30 underline-offset-2">
                {s.label}
              </a>
            </span>
          ))}
        </p>
      </footer>
    </article>
  );
}

function Coaching({ coaching }: { coaching: NonNullable<DeepAnalysis['coaching']> }) {
  const { strongPoints, mainFix, drills, howToCheck } = coaching;
  return (
    <div className="grid grid-cols-2 gap-[12px]">
      <div className="space-y-[12px]">
        <Card>
          <Label>What you do well</Label>
          <ul className="space-y-[0.6em]">
            {strongPoints.map((p) => (
              <li key={p.checkKey} className="flex gap-[0.6em]">
                <span className="mt-[0.1em]">
                  <Mark good />
                </span>
                <span>
                  <span className="block font-bold">{p.title}</span>
                  <span className="text-white/85">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="border-[1.5px] border-highlight">
          <Label>Your one fix</Label>
          <p className="font-display text-[2.1em] font-bold uppercase leading-[0.95] text-highlight">{mainFix.title}</p>
          <p className="mt-[0.5em]">{mainFix.text}</p>
          <p className="mt-[0.5em] text-[0.85em] text-white/60">From the check “{benchmarkFor(mainFix.checkKey).label}”.</p>
        </Card>
      </div>
      <Card>
        <Label>Drills for next week</Label>
        <ol className="space-y-[0.7em]">
          {drills.map((d, i) => (
            <li key={i}>
              <span className="block font-bold">
                {i + 1}. {d.name}
              </span>
              <span className="text-white/85">{d.how}</span> <span className="font-semibold text-highlight">{d.reps}</span>
            </li>
          ))}
        </ol>
        <p className="mt-[0.9em] border-t border-white/15 pt-[0.7em]">
          <span className="font-bold">Is it working? </span>
          <span className="text-white/85">{howToCheck}</span>
        </p>
      </Card>
    </div>
  );
}

/**
 * spec 12: the set-up, the top and impact, captured again from the clip (spec 1: frames aren't
 * kept) with white lines on the body and the club's path so far in the accent colour. One crop
 * for all three, around the golfer, the ball and the club's path, so the stills line up.
 */
function ReportStills({
  model,
  blob,
  analysis,
  swing,
  onStills,
}: {
  model: ReportModel;
  blob: Blob;
  analysis: DeepAnalysis;
  swing: DeepSwing;
  onStills(state: 'ready' | 'failed'): void;
}) {
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const { fps, frameSize, handedness } = analysis.inputs;
  // The latest callback, so a new one from the page doesn't redraw the stills.
  const done = useRef(onStills);
  useEffect(() => {
    done.current = onStills;
  });

  useEffect(() => {
    let cancelled = false;
    const stills = model.stills;
    (async () => {
      const v = await openVideoFrames(blob, fps);
      try {
        const sx = v.width / frameSize.width;
        const crop = cropAround(
          reportStillPoints(swing).map((p): Pt => [p[0] * sx, p[1] * sx]),
          v.width,
          v.height,
          STILL_W / STILL_H,
          0.08,
        );
        const scale = STILL_W / (crop.x1 - crop.x0);
        const view: View = { scale: scale * sx, dx: -crop.x0 * scale, dy: -crop.y0 * scale };
        const accent = accentColour();
        for (const [i, shot] of stills.entries()) {
          const src = await v.frame(shot.frame);
          if (cancelled) return;
          const ctx = canvases.current[i]?.getContext('2d');
          if (!ctx) continue;
          ctx.drawImage(src, crop.x0, crop.y0, crop.x1 - crop.x0, crop.y1 - crop.y0, 0, 0, STILL_W, STILL_H);
          // As the coach player: the club under the body.
          drawClubPath(ctx, clubAt(swing, shot.frame), view, frameSize.height, 1, LINE_WEIGHT, accent);
          drawBody(ctx, pointsAt(swing, shot.frame), handedness, view, frameSize.height, LINE_WEIGHT, WHITE_LINES);
        }
      } finally {
        v.close();
      }
      if (!cancelled) done.current('ready');
    })().catch(() => {
      if (!cancelled) done.current('failed');
    });
    return () => {
      cancelled = true;
    };
  }, [blob, swing, model.stills, fps, frameSize, handedness]);

  return (
    <div className="grid grid-cols-3 gap-[8px]">
      {model.stills.map((s, i) => (
        <figure key={s.name} className="min-w-0">
          <canvas
            ref={(el) => {
              canvases.current[i] = el;
            }}
            width={STILL_W}
            height={STILL_H}
            role="img"
            aria-label={`${s.caption}: the swing with white lines on your body and the club’s path in yellow`}
            className="block aspect-[5/7] w-full rounded-[6px] bg-white/[0.06]"
          />
          <figcaption className="mt-[4px] text-[10.5px] text-white/75">{s.caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}
