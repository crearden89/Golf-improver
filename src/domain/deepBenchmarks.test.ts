import { describe, expect, it } from 'vitest';
import { CHECK_KEYS } from '../ai/deepAnalysis/prompts';
import { BENCHMARKS, BENCHMARK_SOURCES, BENCHMARKS_RETRIEVED, PRO_TIMING } from './deepBenchmarks';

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

describe('a pro’s swing time, for the timing chart (spec 11 and 12)', () => {
  it('sits in the middle of the pro ranges: 0.75 to 0.9 s back, 0.25 to 0.3 s down', () => {
    expect(PRO_TIMING.backswingS).toBeGreaterThanOrEqual(0.75);
    expect(PRO_TIMING.backswingS).toBeLessThanOrEqual(0.9);
    expect(PRO_TIMING.downswingS).toBeGreaterThanOrEqual(0.25);
    expect(PRO_TIMING.downswingS).toBeLessThanOrEqual(0.3);
  });
  it('keeps the tour rhythm of 3 to 1', () => {
    expect(PRO_TIMING.backswingS / PRO_TIMING.downswingS).toBeCloseTo(3, 9);
  });
});
