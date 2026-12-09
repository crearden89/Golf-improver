import type { Round, StageId } from '../domain/types';
import { benchmarkMet, getStage } from '../domain/stages';
import { fmtNum } from '../format';

export function BenchmarkTable({ rounds, stage, caption }: { rounds: Round[]; stage: StageId; caption: string }) {
  const st = getStage(stage);
  return (
    <table className="w-full text-sm">
      <caption className="mb-2 text-left text-stone-600">{caption}</caption>
      <thead>
        <tr className="text-left text-stone-500">
          <th className="py-1 font-medium">Measure</th>
          <th className="py-1 text-right font-medium">You</th>
          <th className="py-1 text-right font-medium">Target</th>
          <th className="py-1 text-right font-medium">
            <span className="sr-only">Met</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-stone-100">
        {st.benchmarks.map((b) => {
          const v = b.value(rounds);
          const met = benchmarkMet(b, v);
          const unit = b.unit === 'pct' ? '%' : '';
          return (
            <tr key={b.key}>
              <td className="py-2">{b.label}</td>
              <td className="py-2 text-right font-semibold tabular-nums">{v === null ? '–' : `${fmtNum(v)}${unit}`}</td>
              <td className="py-2 text-right tabular-nums text-stone-600">
                {b.direction === 'max' ? '≤' : '≥'}
                {b.target}
                {unit}
              </td>
              <td className="py-2 pl-2 text-right">
                {met === null ? (
                  <span className="text-stone-400" aria-label="No data">·</span>
                ) : met ? (
                  <span className="font-bold text-fairway-700" aria-label="Target met">✓</span>
                ) : (
                  <span className="font-bold text-amber-600" aria-label="Not yet">✗</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
