import { useState } from 'react';
import type { Round } from '../domain/types';
import { roundStats } from '../domain/stats';
import { fmtShort } from '../format';

/**
 * Score per full 18-hole round over time, with the stage target as a dashed reference line.
 * One series, so no legend; tap a dot to read its value.
 */
export function ScoreChart({ rounds, target }: { rounds: Round[]; target: number }) {
  const pts = [...rounds]
    .filter((r) => r.holes.length === 18)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(-20)
    .map((r) => ({ id: r.id, date: r.date, score: roundStats(r).score }));
  const [sel, setSel] = useState<number | null>(null);
  if (pts.length === 0) return <p className="text-stone-500">Log a full 18-hole round to see your score trend.</p>;

  const W = 340;
  const H = 180;
  const pad = { l: 34, r: 12, t: 14, b: 26 };
  const scores = pts.map((p) => p.score);
  const lo = Math.floor((Math.min(...scores, target) - 3) / 5) * 5;
  const hi = Math.ceil((Math.max(...scores, target) + 3) / 5) * 5;
  const x = (i: number) => pad.l + (pts.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (pts.length - 1));
  const y = (v: number) => pad.t + ((hi - v) * (H - pad.t - pad.b)) / (hi - lo);
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += hi - lo > 30 ? 10 : 5) ticks.push(v);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
  const s = sel !== null ? pts[sel] : null;

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Scores for your last ${pts.length} full rounds. Target ${target}.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e7e5e4" strokeWidth={1} />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#78716c">
              {t}
            </text>
          </g>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} stroke="#a16207" strokeWidth={1.5} strokeDasharray="5 4" />
        <text x={W - pad.r} y={y(target) - 5} textAnchor="end" fontSize={11} fill="#57534e">
          Target: under {target}
        </text>
        <path d={line} fill="none" stroke="#15803d" strokeWidth={2} strokeLinejoin="round" />
        {pts.map((p, i) => (
          <g key={p.id ?? i} onClick={() => setSel(sel === i ? null : i)} style={{ cursor: 'pointer' }}>
            {/* larger invisible hit target */}
            <circle cx={x(i)} cy={y(p.score)} r={14} fill="transparent" />
            <circle
              cx={x(i)}
              cy={y(p.score)}
              r={sel === i ? 6 : 4.5}
              fill={p.score < target ? '#15803d' : '#ffffff'}
              stroke="#15803d"
              strokeWidth={2}
            >
              <title>
                {fmtShort(p.date)}: {p.score}
              </title>
            </circle>
          </g>
        ))}
        <text x={pad.l} y={H - 6} fontSize={11} fill="#78716c">
          {fmtShort(pts[0].date)}
        </text>
        {pts.length > 1 && (
          <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize={11} fill="#78716c">
            {fmtShort(pts[pts.length - 1].date)}
          </text>
        )}
      </svg>
      <figcaption className="mt-1 text-sm text-stone-600">
        {s ? (
          <>
            <strong>{s.score}</strong> on {fmtShort(s.date)}
          </>
        ) : (
          'Filled dots beat the target. Tap a dot for details.'
        )}
      </figcaption>
    </figure>
  );
}
