import { describe, expect, it } from 'vitest';
// Tests may read the golden files; the app never imports from docs/ (spec 13.1).
import landmarksRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.landmarks.json?raw';
import expectedRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.expected.json?raw';
import { analyseSwing, centredMean, unwrapRad, type SwingTrack } from './deepMetrics';

const track = JSON.parse(landmarksRaw) as SwingTrack;
const golden = JSON.parse(expectedRaw) as { expected: Record<string, unknown>; tolerance: Record<string, number> };

/** Flatten nested objects and arrays to dotted keys: times.addressWindow.0, checks.tempo … */
function flatten(o: unknown, prefix = ''): Map<string, unknown> {
  const out = new Map<string, unknown>();
  if (o !== null && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) for (const [kk, vv] of flatten(v, prefix ? `${prefix}.${k}` : k)) out.set(kk, vv);
  } else out.set(prefix, o);
  return out;
}

/** The tolerance stored in expected.json for a key: an exact entry, or a "family.*" wildcard. */
function storedTolerance(key: string): number | undefined {
  if (key in golden.tolerance) return golden.tolerance[key];
  const family = key.split('.')[0];
  return golden.tolerance[`${family}.*`];
}

const expected = flatten(golden.expected);
const actual = flatten(analyseSwing(track));

describe('golden swing (spec 13.1)', () => {
  it('matches every golden number within the tolerances stored in expected.json', () => {
    const checked: string[] = [];
    for (const [key, want] of expected) {
      const tol = storedTolerance(key);
      if (tol === undefined) continue;
      checked.push(key);
      const got = actual.get(key);
      if (typeof want === 'boolean' || tol === 0) expect(got, key).toBe(want);
      else expect(Math.abs((got as number) - (want as number)), `${key}: got ${String(got)}, want ${String(want)} ±${tol}`).toBeLessThanOrEqual(tol);
    }
    // Every family the spec names is covered: times, timings, angles, head, hips, scale, checks, score.
    expect(checked).toEqual(expect.arrayContaining(['times.impact', 'tempo', 'spineDeg.address', 'leadKneeDeg.top', 'trailKneeDeg.impact', 'headMaxCm', 'hipTurnBackDeg', 'hipsOpenAtImpactDeg', 'pxPerCm', 'score', 'checks.tempo']));
    // 8 times, 3 timings, 9 angles, head, 2 hips, scale, score and 9 checks carry a stored tolerance.
    expect(checked).toHaveLength(34);
  });

  it('scores 3 of 9, passing set-up, head and back knee only', () => {
    const r = analyseSwing(track);
    expect(r.score).toBe(3);
    expect(Object.entries(r.checks).filter(([, ok]) => ok).map(([k]) => k)).toEqual(['setupBend', 'headSteady', 'trailKneeLoads']);
  });

  // The app's maths is a line-by-line port of reference_metrics.py, so on the same inputs it should
  // agree to the 3 decimal places the reference printed, not just within the phone tolerances.
  it('reproduces the reference script to its printed precision', () => {
    for (const [key, want] of expected) {
      const got = actual.get(key);
      if (typeof want === 'number') expect(Math.abs((got as number) - want), `${key}: got ${String(got)}, want ${want}`).toBeLessThanOrEqual(0.0015);
      else expect(got, key).toEqual(want);
    }
  });
});

describe('series helpers', () => {
  it('centredMean pads the ends by repeating them', () => {
    expect(centredMean([1, 2, 3, 10], 3)).toEqual([(1 + 1 + 2) / 3, 2, 5, (3 + 10 + 10) / 3]);
  });
  it('unwrapRad removes jumps of more than half a turn', () => {
    const got = unwrapRad([3.1, -3.1, -3.0]);
    expect(got[1]).toBeCloseTo(-3.1 + 2 * Math.PI, 10);
    expect(got[2]).toBeCloseTo(-3.0 + 2 * Math.PI, 10);
  });
});
