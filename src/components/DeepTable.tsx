import { BENCHMARKS } from '../domain/deepBenchmarks';
import { formatValue, type CheckResults } from '../domain/deepChecks';
import { checkValues, type MeasureValues } from '../domain/deepMetrics';
import { IconCross, IconTick } from './icons';
import { keepUnit } from '../format';

/**
 * You against the pros (spec "User flow" 3.4 and 7), styled like BenchmarkTable: the nine checks,
 * your number, the pro's, and a drawn tick or cross with the result in words for screen readers.
 * The hip checks carry a "rough" tag: hip turn from a phone video is always low confidence (spec 6).
 */
export function DeepTable({ metrics, checks, caption }: { metrics: MeasureValues; checks: CheckResults; caption: string }) {
  const values = checkValues(metrics);
  return (
    <table className="w-full table-fixed">
      <caption className="caps mb-2 text-left text-[0.8rem] text-pencil">{caption}</caption>
      <thead>
        <tr className="caps text-left text-[0.75rem] text-pencil">
          <th scope="col" className="py-1 font-semibold">
            What we checked
          </th>
          <th scope="col" className="w-[5.4rem] py-1 text-right font-semibold">
            You
          </th>
          <th scope="col" className="w-[5.4rem] py-1 pl-2 text-right font-semibold">
            Pro
          </th>
          <th scope="col" className="w-8 py-1">
            <span className="sr-only">Result</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-ink/15">
        {BENCHMARKS.map((b) => {
          const passed = checks[b.key];
          return (
            <tr key={b.key} className="align-top">
              <td className="py-2 pr-1">
                <span className="leading-snug">{b.label}</span>
                {b.confidence === 'low' && <span className="caps ml-1.5 text-[0.7rem] text-pencil">rough</span>}
                <span className="block text-sm text-pencil">Most golfers: {keepUnit(b.average)}</span>
              </td>
              <td className="py-2 text-right font-display text-lg font-semibold leading-tight tabular-nums">{keepUnit(formatValue(b.key, values[b.key]))}</td>
              <td className="py-2 pl-2 text-right text-sm leading-snug text-pencil">{keepUnit(b.pro)}</td>
              <td className="py-2 text-right">
                {passed ? (
                  <span className="inline-flex text-xl text-course">
                    <IconTick />
                    <span className="sr-only">Good</span>
                  </span>
                ) : (
                  <span className="inline-flex text-xl text-mark">
                    <IconCross />
                    <span className="sr-only">Work on</span>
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
