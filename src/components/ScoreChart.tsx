import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Round } from '../domain/types';
import { roundStats } from '../domain/stats';
import { fmtShort } from '../format';

/*
  Score for each full 18-hole round over time (the last 20). One series in course green, so no legend.
  The stage target is a dashed red line, labelled at its end. Rounds that beat it get a filled dot, the
  rest an open one, so it doesn't rely on colour. Only the latest score and the best are labelled; tap
  or drag (or use the arrow keys) to read any round, and the same numbers are in the table underneath.
*/
export function ScoreChart({ rounds, target }: { rounds: Round[]; target: number }) {
  const [sel, setSel] = useState<number | null>(null);
  const pts = [...rounds]
    .filter((r) => r.holes.length === 18)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id ?? 0) - (b.id ?? 0)))
    .slice(-20)
    .map((r) => ({ id: r.id, date: r.date, course: r.courseName, score: roundStats(r).score }));
  if (pts.length === 0) return <p className="text-pencil">Log a full 18-hole round to see your score trend.</p>;

  const W = 340;
  const H = 176;
  const pad = { l: 30, r: 40, t: 16, b: 24 };
  const scores = pts.map((p) => p.score);
  const lo = Math.floor((Math.min(...scores, target) - 2) / 5) * 5;
  const hi = Math.ceil((Math.max(...scores, target) + 2) / 5) * 5;
  const step = hi - lo > 30 ? 10 : 5;
  // Rounds are evenly spaced: one round, one step along.
  const x = (i: number) => pad.l + (pts.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (pts.length - 1));
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);

  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
  const last = pts.length - 1;
  const bestI = scores.reduce((best, v, i) => (v < scores[best] ? i : best), 0);
  const cur = sel ?? last;
  const p = pts[cur];

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    pts.forEach((_, i) => {
      if (Math.abs(x(i) - sx) < Math.abs(x(best) - sx)) best = i;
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
      {/* The readout: value first, then which round. */}
      <p aria-live="polite" className="flex items-baseline gap-2">
        <span className="font-display text-2xl font-bold">{p.score}</span>
        <span className="min-w-0 truncate text-sm text-pencil">
          {cur === last ? 'your latest, ' : ''}
          {fmtShort(p.date)} at {p.course}
        </span>
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-course/40"
        role="img"
        tabIndex={0}
        aria-label={`Scores for your last ${pts.length === 1 ? 'full round' : `${pts.length} full rounds`}, from ${scores[0]} to ${scores[last]}. The target is under ${target}. Use the arrow keys to read each one.`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => (e.buttons || e.pointerType === 'mouse') && pick(e)}
        onKeyDown={keys}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line className="stroke-rule" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} strokeWidth={1} />
            <text className="fill-pencil font-display tabular-nums" x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={12}>
              {t}
            </text>
          </g>
        ))}
        {/* The target, labelled where the line ends. */}
        <line className="stroke-mark" x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} strokeWidth={1.5} strokeDasharray="5 4" />
        <text className="fill-mark font-display" x={W - pad.r + 4} y={y(target) + 4} fontSize={12} fontWeight={600}>
          {target}
        </text>
        {sel !== null && <line className="stroke-ink" x1={x(cur)} x2={x(cur)} y1={pad.t - 6} y2={H - pad.b} strokeOpacity={0.45} strokeWidth={1} />}
        <path className="stroke-course" d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((q, i) => (
          <circle
            key={q.id ?? i}
            className={q.score < target ? 'fill-course stroke-paper' : 'fill-paper stroke-course'}
            cx={x(i)}
            cy={y(q.score)}
            r={i === cur && sel !== null ? 5.5 : 4.5}
            strokeWidth={q.score < target ? 2 : 1.75}
          />
        ))}
        {/* The best round, labelled when it isn't the latest. */}
        {bestI !== last && (
          <text className="fill-ink font-display" x={x(bestI)} y={y(scores[bestI]) + 18} textAnchor="middle" fontSize={12}>
            best {scores[bestI]}
          </text>
        )}
        {/* The latest score: above its dot, or below it when the dot is near the top. */}
        <text
          className="fill-ink font-display"
          x={x(last)}
          y={y(scores[last]) < pad.t + 14 ? y(scores[last]) + 20 : y(scores[last]) - 9}
          textAnchor="middle"
          fontSize={14}
          fontWeight={700}
        >
          {scores[last]}
        </text>
        <text className="fill-pencil font-display tabular-nums" x={pad.l} y={H - 6} fontSize={12}>
          {fmtShort(pts[0].date)}
        </text>
        {last > 0 && (
          <text className="fill-pencil font-display tabular-nums" x={W - pad.r} y={H - 6} textAnchor="end" fontSize={12}>
            {fmtShort(pts[last].date)}
          </text>
        )}
      </svg>
      <figcaption className="text-sm text-pencil">
        Dashed red line: the target, under {target}. Filled dots beat it. Tap the chart to read any round.
      </figcaption>
      <details className="text-sm">
        <summary className="caps min-h-11 cursor-pointer py-2 text-[0.8rem] text-pencil">Show as a table</summary>
        <table className="w-full">
          <thead>
            <tr className="caps text-left text-[0.75rem] text-pencil">
              <th scope="col" className="py-1 font-semibold">
                Date
              </th>
              <th scope="col" className="py-1 font-semibold">
                Course
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                Score
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/10">
            {[...pts].reverse().map((q, i) => (
              <tr key={q.id ?? i}>
                <td className="py-1 tabular-nums">{fmtShort(q.date)}</td>
                <td className="max-w-0 truncate py-1 pr-2">{q.course}</td>
                <td className="py-1 text-right font-display text-base font-semibold tabular-nums">
                  {q.score}
                  {q.score < target && <span className="sr-only"> (beat the target)</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
