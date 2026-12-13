import { describe, expect, it } from 'vitest';
import { CHECK_KEYS } from '../ai/deepAnalysis/prompts';
import { BENCHMARKS, BENCHMARK_SOURCES, BENCHMARKS_RETRIEVED } from './deepBenchmarks';

describe('benchmarks (spec 7 and 9)', () => {
  it('has the nine checks in the order the golfer sees them', () => {
    expect(BENCHMARKS.map((b) => b.key)).toEqual([...CHECK_KEYS]);
  });
  it('marks only the two hip checks as low confidence', () => {
    expect(BENCHMARKS.filter((b) => b.confidence === 'low').map((b) => b.key)).toEqual(['hipTurnBack', 'hipsOpenAtImpact']);
  });
  it('cites a known source with a web address for every check', () => {
    for (const b of BENCHMARKS) {
      expect(b.sources.length, b.key).toBeGreaterThan(0);
      for (const s of b.sources) expect(BENCHMARK_SOURCES[s]?.url, `${b.key} → ${s}`).toMatch(/^https:\/\//);
    }
  });
  it('keeps the date the values were looked up', () => {
    expect(BENCHMARKS_RETRIEVED).toBe('2026-12-13');
  });
  it('gives every rule at least one limit', () => {
    for (const b of BENCHMARKS) expect(b.min !== undefined || b.max !== undefined, b.key).toBe(true);
  });
});
