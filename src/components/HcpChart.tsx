import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { fmtShort } from '../format';

export interface HcpPoint {
  id: string;
  date: string;
  index: number;
}

/*
  Handicap after each score, over time. One series (course green, 8.4:1 on the paper), so no legend.
  Only the latest value and the low point are labelled; tap or drag (or use the arrow keys) to read
  any score, and the same numbers are in the table underneath.
*/
export function HcpChart({ points }: { points: HcpPoint[] }) {
  const [sel, setSel] = useState<number | null>(null);
  if (points.length === 0) return null;

  const W = 340;
  const H = 168;
  const pad = { l: 28, r: 38, t: 16, b: 24 };
  const times = points.map((p) => new Date(`${p.date}T12:00:00`).getTime());
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const vals = points.map((p) => p.index);
  const span = Math.max(...vals) - Math.min(...vals);
  const step = span <= 4 ? 1 : span <= 10 ? 2 : span <= 25 ? 5 : 10;
  const lo = Math.floor((Math.min(...vals) - 0.5) / step) * step;
  const hi = Math.ceil((Math.max(...vals) + 0.5) / step) * step;
  const x = (t: number) => pad.l + (t1 === t0 ? (W - pad.l - pad.r) / 2 : ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(times[i]).toFixed(1)},${y(p.index).toFixed(1)}`).join(' ');
  const last = points.length - 1;
  const lowI = vals.reduce((best, v, i) => (v < vals[best] ? i : best), 0);
  const cur = sel ?? last;
  const p = points[cur];

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    times.forEach((t, i) => {
      if (Math.abs(x(t) - sx) < Math.abs(x(times[best]) - sx)) best = i;
    });
    setSel(best);
  };
  const keys = (e: KeyboardEvent) => {
    const to = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setSel(Math.max(0, Math.min(last, to)));
  };

  return (
    <figure className="space-y-1">
      {/* The readout: value first, then when. */}
      <p aria-live="polite" className="flex items-baseline gap-2">
        <span className="font-display text-2xl font-bold">{p.index.toFixed(1)}</span>
        <span className="text-sm text-pencil">
          {cur === last ? 'now, after your score on ' : 'after your score on '}
          {fmtShort(p.date)}
        </span>
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-course/40"
        role="img"
        tabIndex={0}
        aria-label={`Handicap after each of your last ${points.length} scores, from ${vals[0].toFixed(1)} to ${vals[last].toFixed(1)}. Use the arrow keys to read each one.`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => (e.buttons || e.pointerType === 'mouse') && pick(e)}
        onKeyDown={keys}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--color-rule)" strokeWidth={1} />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={12} fill="var(--color-pencil)" className="font-display tabular-nums">
              {t}
            </text>
          </g>
        ))}
        {sel !== null && <line x1={x(times[cur])} x2={x(times[cur])} y1={pad.t - 6} y2={H - pad.b} stroke="var(--color-ink)" strokeOpacity={0.45} strokeWidth={1} />}
        <path d={line} fill="none" stroke="var(--color-course)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

        {/* The low point, labelled when it isn't the latest. */}
        {lowI !== last && (
          <>
            <circle cx={x(times[lowI])} cy={y(vals[lowI])} r={4} fill="var(--color-course)" stroke="var(--color-paper)" strokeWidth={2} />
            <text x={x(times[lowI])} y={y(vals[lowI]) + 18} textAnchor="middle" fontSize={12} fill="var(--color-ink)" className="font-display">
              low {vals[lowI].toFixed(1)}
            </text>
          </>
        )}
        {/* The latest value, at the end of the line. */}
        <circle cx={x(times[last])} cy={y(vals[last])} r={4.5} fill="var(--color-course)" stroke="var(--color-paper)" strokeWidth={2} />
        <text x={x(times[last]) + 8} y={y(vals[last]) + 4.5} fontSize={14} fontWeight={700} fill="var(--color-ink)" className="font-display">
          {vals[last].toFixed(1)}
        </text>
        {sel !== null && sel !== last && <circle cx={x(times[cur])} cy={y(vals[cur])} r={5} fill="var(--color-course)" stroke="var(--color-paper)" strokeWidth={2} />}

        <text x={pad.l} y={H - 6} fontSize={12} fill="var(--color-pencil)" className="font-display tabular-nums">
          {fmtShort(points[0].date)}
        </text>
        {last > 0 && (
          <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize={12} fill="var(--color-pencil)" className="font-display tabular-nums">
            {fmtShort(points[last].date)}
          </text>
        )}
      </svg>
      <figcaption className="text-sm text-pencil">Lower is better. Tap the chart to read any score.</figcaption>
      <details className="text-sm">
        <summary className="caps min-h-11 cursor-pointer py-2 text-[0.8rem] text-pencil">Show as a table</summary>
        <table className="w-full">
          <thead>
            <tr className="caps text-left text-[0.75rem] text-pencil">
              <th scope="col" className="py-1 font-semibold">Date</th>
              <th scope="col" className="py-1 text-right font-semibold">Handicap after</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/10">
            {[...points].reverse().map((q) => (
              <tr key={q.id}>
                <td className="py-1 tabular-nums">{fmtShort(q.date)}</td>
                <td className="py-1 text-right font-display text-base font-semibold tabular-nums">{q.index.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
