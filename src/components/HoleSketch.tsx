import { useId } from 'react';

/*
  A pencil sketch of the hole, like a page of a yardage book: tee at the bottom, green and flag
  at the top, the fairway between with a dotted line of play. It is a generic shape for the par,
  not the real hole; the bend changes with the hole number so the holes don't all look alike.
*/

/** A bumpy outline for a stand of trees, seen from above. */
function trees(cx: number, cy: number, r: number): string {
  const pts = 9;
  let d = `M${cx + r} ${cy}`;
  for (let i = 1; i <= pts; i++) {
    const a0 = ((i - 0.5) / pts) * Math.PI * 2;
    const a1 = (i / pts) * Math.PI * 2;
    const cr = r * 1.32;
    d += ` Q${(cx + cr * Math.cos(a0)).toFixed(1)} ${(cy + cr * Math.sin(a0)).toFixed(1)} ${(cx + r * Math.cos(a1)).toFixed(1)} ${(cy + r * Math.sin(a1)).toFixed(1)}`;
  }
  return d;
}

export function HoleSketch({ par, hole, className = '' }: { par: number; hole: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  // Which way the hole bends: straight every third hole, otherwise alternating.
  const dir = hole % 3 === 0 ? 0 : hole % 2 ? 1 : -1;
  const p3 = par <= 3;
  const p5 = par >= 5;

  const green = p3 ? { x: 60 + (dir || 1) * 8, y: 56, rx: 20, ry: 14 } : { x: 60 + dir * (p5 ? 14 : 24), y: 34, rx: 17, ry: 12 };
  const tee = { x: 60, y: 183 };
  const start = { x: 60, y: p5 ? 164 : 158 };
  const end = { x: green.x, y: green.y + green.ry + 6 };

  // Centre line of the fairway; the dotted line of play runs from the tee along it to the flag.
  const curve = p5 ? `C${60 - dir * 30} 125 ${60 + dir * 36} 88 ${end.x} ${end.y}` : `Q60 ${end.y + 22} ${end.x} ${end.y}`;
  const fairway = `M${start.x} ${start.y} ${curve}`;
  const line = p3 ? `M${tee.x} ${tee.y - 5} L${green.x} ${green.y}` : `M${tee.x} ${tee.y - 5} L${start.x} ${start.y} ${curve} L${green.x} ${green.y}`;

  const side = dir || 1;
  return (
    <svg viewBox="0 0 120 200" className={className} role="img" aria-label={`Sketch of a par ${par}`}>
      <defs>
        <pattern id={`${id}sand`} width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.55" fill="var(--color-rule-strong)" />
        </pattern>
      </defs>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {/* Trees along the sides */}
        {[
          [18, 150, 9],
          [102, 128, 8],
          [16, 96, 8],
          [104, 70, 9],
          [p3 ? 100 : 22, p3 ? 150 : 46, 7],
        ].map(([x, y, r]) => (
          <path key={`${x}-${y}`} d={trees(x, y, r)} fill="var(--color-course-light)" stroke="var(--color-course)" strokeWidth={1.1} />
        ))}

        {/* Water to carry on odd par 3s */}
        {p3 && hole % 2 === 1 && (
          <g stroke="var(--color-pencil)" strokeWidth={1.1}>
            <path d="M28 112c4-3 8-3 12 0s8 3 12 0 8-3 12 0 8 3 12 0 8-3 12 0" />
            <path d="M34 120c4-3 8-3 12 0s8 3 12 0 8-3 12 0 8 3 12 0" />
            <path d="M30 128c4-3 8-3 12 0s8 3 12 0 8-3 12 0 8 3 12 0 8-3 12 0" />
          </g>
        )}

        {/* Fairway: a green wash with a pencil edge */}
        {!p3 && (
          <>
            <path d={fairway} stroke="var(--color-course)" strokeWidth={30} />
            <path d={fairway} stroke="var(--color-course-light)" strokeWidth={27.5} />
          </>
        )}

        {/* Bunkers */}
        <ellipse
          cx={green.x - side * (green.rx + 4)}
          cy={green.y + 6}
          rx={7}
          ry={4.5}
          transform={`rotate(${side * -30} ${green.x - side * (green.rx + 4)} ${green.y + 6})`}
          fill={`url(#${id}sand)`}
          stroke="var(--color-rule-strong)"
          strokeWidth={1.1}
        />
        {!p3 && (
          <ellipse
            cx={60 + side * 22}
            cy={p5 ? 118 : 96}
            rx={6}
            ry={9}
            fill={`url(#${id}sand)`}
            stroke="var(--color-rule-strong)"
            strokeWidth={1.1}
          />
        )}
        {p3 && <ellipse cx={green.x + side * 6} cy={green.y + green.ry + 7} rx={9} ry={3.8} fill={`url(#${id}sand)`} stroke="var(--color-rule-strong)" strokeWidth={1.1} />}

        {/* Green */}
        <ellipse cx={green.x} cy={green.y} rx={green.rx} ry={green.ry} fill="var(--color-course-light)" stroke="var(--color-course)" strokeWidth={1.6} />
        <ellipse cx={green.x} cy={green.y} rx={green.rx - 4} ry={green.ry - 3.5} stroke="var(--color-course)" strokeWidth={0.6} strokeDasharray="1.5 2" />

        {/* Line of play */}
        <path d={line} stroke="var(--color-ink)" strokeWidth={1} strokeDasharray="1.6 3" opacity={0.7} />

        {/* Tee */}
        <rect x={tee.x - 9} y={tee.y - 4} width={18} height={8} rx={1.5} fill="var(--color-paper-light)" stroke="var(--color-ink)" strokeWidth={1.3} />

        {/* Flag */}
        <path d={`M${green.x} ${green.y + 1}V${green.y - 17}`} stroke="var(--color-ink)" strokeWidth={1.3} />
        <path d={`M${green.x} ${green.y - 17}l9 3-9 3z`} fill="var(--color-mark)" stroke="var(--color-mark)" strokeWidth={1} />
        <circle cx={green.x} cy={green.y + 1} r={1.4} fill="var(--color-ink)" />
      </g>
    </svg>
  );
}
