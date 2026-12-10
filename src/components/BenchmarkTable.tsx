import type { Round, StageId } from '../domain/types';
import { benchmarkMet, getStage } from '../domain/stages';
import { fmtNum } from '../format';
import { IconCross, IconTick } from './icons';

/** The stage's targets in words: "34 or fewer", "70% or more". */
function targetText(target: number, direction: 'max' | 'min', pct: boolean): string {
  const t = `${target}${pct ? '%' : ''}`;
  if (direction === 'min') return `${t} or more`;
  return `${t} or ${pct ? 'less' : 'fewer'}`;
}

/** Your numbers against the stage's targets, with a drawn tick or cross (shape, not just colour). */
export function BenchmarkTable({ rounds, stage, caption }: { rounds: Round[]; stage: StageId; caption: string }) {
  const st = getStage(stage);
  return (
    <table className="w-full table-fixed">
      <caption className="caps mb-2 text-left text-[0.8rem] text-pencil">{caption}</caption>
      <thead>
        <tr className="caps text-left text-[0.75rem] text-pencil">
          <th scope="col" className="py-1 font-semibold">
            Measure
          </th>
          <th scope="col" className="w-[3.6rem] py-1 text-right font-semibold">
            You
          </th>
          <th scope="col" className="w-[6.6rem] py-1 pl-2 text-right font-semibold">
            Target
          </th>
          <th scope="col" className="w-8 py-1">
            <span className="sr-only">Met</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-ink/15">
        {st.benchmarks.map((b) => {
          const v = b.value(rounds);
          const met = benchmarkMet(b, v);
          const pct = b.unit === 'pct';
          return (
            <tr key={b.key} className="align-top">
              <td className="py-2 pr-1">{b.label}</td>
              <td className="py-2 text-right font-display text-lg font-semibold tabular-nums">{v === null ? '–' : `${fmtNum(v)}${pct ? '%' : ''}`}</td>
              <td className="py-2 pl-2 text-right text-sm text-pencil">{targetText(b.target, b.direction, pct)}</td>
              <td className="py-2 text-right">
                {met === null ? (
                  <span className="text-pencil">
                    –<span className="sr-only">no data yet</span>
                  </span>
                ) : met ? (
                  <span className="inline-flex text-xl text-course">
                    <IconTick />
                    <span className="sr-only">target met</span>
                  </span>
                ) : (
                  <span className="inline-flex text-xl text-mark">
                    <IconCross />
                    <span className="sr-only">not yet</span>
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
