import { PRO_TIMING } from '../domain/deepBenchmarks';
import { timingCaption } from '../domain/deepChecks';

/**
 * Swing time against a pro (spec "User flow" 3.5 and 12): two stacked bars, the backswing in grey
 * and the downswing in the accent. Inline SVG, so it prints sharp in the report too.
 * paper: the results page; dark: the player report.
 */
const THEMES = {
  paper: {
    text: 'var(--color-ink)',
    muted: 'var(--color-pencil)',
    grid: 'var(--color-rule)',
    back: 'var(--color-pencil)',
    down: 'var(--color-course)',
    onBack: 'var(--color-paper)',
    onDown: 'var(--color-paper)',
  },
  dark: { text: '#ffffff', muted: '#a3aab5', grid: '#2b352f', back: '#6b7280', down: 'var(--color-highlight)', onBack: '#ffffff', onDown: '#141c17' },
} as const;

const X0 = 30;
const X1 = 195;
const GAP = 2;
/** Whether a label fits inside a bar: about 5.6 units a character at font size 10, plus a little room. */
const fits = (width: number, text: string) => width >= text.length * 5.6 + 4;

export function TimingChart({ backswingS, downswingS, theme = 'paper' }: { backswingS: number; downswingS: number; theme?: keyof typeof THEMES }) {
  const c = THEMES[theme];
  const longestS = Math.max(backswingS + downswingS, PRO_TIMING.backswingS + PRO_TIMING.downswingS);
  const axisS = Math.max(1, Math.ceil(longestS));
  const k = (X1 - X0 - GAP) / axisS;
  const s1 = (x: number) => x.toFixed(1);
  const rows = [
    { label: 'You', y: 18, back: backswingS, down: downswingS, words: true },
    { label: 'Pro', y: 58, back: PRO_TIMING.backswingS, down: PRO_TIMING.downswingS, words: false },
  ];
  const label = `Swing time. You: ${s1(backswingS)} seconds back and ${s1(downswingS)} seconds down. A pro: ${s1(PRO_TIMING.backswingS)} seconds back and ${s1(PRO_TIMING.downswingS)} seconds down.`;
  return (
    <figure>
      <svg viewBox="0 0 200 108" width="100%" role="img" aria-label={label} className="block">
        <g fontSize="10" fill={c.muted}>
          {Array.from({ length: axisS + 1 }, (_, s) => (
            <g key={s}>
              <line x1={X0 + s * k} y1="12" x2={X0 + s * k} y2="92" stroke={c.grid} strokeWidth="0.6" />
              <text x={X0 + s * k} y="104" textAnchor="middle">
                {s === axisS ? `${s} s` : s}
              </text>
            </g>
          ))}
        </g>
        {rows.map((r) => {
          const wBack = r.back * k;
          const wDown = r.down * k;
          const downX = X0 + wBack + GAP;
          // "back 2.1" when it fits, else just "2.1"; a downswing too short for either is labelled after its bar.
          const backText = [r.words ? `back ${s1(r.back)}` : '', s1(r.back)].find((t) => t && fits(wBack, t));
          const downText = [r.words ? `down ${s1(r.down)}` : '', s1(r.down)].find((t) => t && fits(wDown, t));
          return (
            <g key={r.label} fontSize="10" fontWeight="700">
              <text x="0" y={r.y + 15} fill={c.text} fontSize="11">
                {r.label}
              </text>
              <rect x={X0} y={r.y} width={wBack} height="22" rx="2" fill={c.back} />
              <rect x={downX} y={r.y} width={wDown} height="22" rx="2" fill={c.down} />
              {backText && (
                <text x={X0 + wBack / 2} y={r.y + 15} fill={c.onBack} textAnchor="middle">
                  {backText}
                </text>
              )}
              {downText ? (
                <text x={downX + wDown / 2} y={r.y + 15} fill={c.onDown} textAnchor="middle">
                  {downText}
                </text>
              ) : (
                <text x={downX + wDown + 3} y={r.y + 15} fill={c.text}>
                  {s1(r.down)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {/* Sized from the text around it, so the legend shrinks with the report's smaller type. */}
      <div className="mt-2 flex gap-4 text-[0.875em]" style={{ color: c.muted }} aria-hidden>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-3 w-3 rounded-[2px]" style={{ background: c.back }} />
          Swing back
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-3 w-3 rounded-[2px]" style={{ background: c.down }} />
          Swing down
        </span>
      </div>
      <figcaption className="mt-2 leading-snug" style={{ color: c.text }}>
        {timingCaption(backswingS / downswingS)}
      </figcaption>
    </figure>
  );
}
