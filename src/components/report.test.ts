import { describe, expect, it } from 'vitest';
import type { DeepAnalysis, DeepSwing } from '../domain/types';
import type { Pt } from '../domain/deepMetrics';
import { BENCHMARKS, BENCHMARK_SOURCES } from '../domain/deepBenchmarks';
import { formatValue, type CheckResults } from '../domain/deepChecks';
import { analyseSwing, checkValues, type SwingTrack } from '../domain/deepMetrics';
import { keepUnit } from '../format';
import { reportModel, reportStillPoints } from './report';
// Tests may read the golden files; the app never imports from docs/ (spec 13.1).
import landmarksRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.landmarks.json?raw';

/** The golden swing's real numbers in a saved analysis (score 3 of 9). */
function goldenSwing(): DeepSwing {
  const track = JSON.parse(landmarksRaw) as SwingTrack;
  const { times, frames, checks, score, impactSource, impactConfidence, live, ...metrics } = analyseSwing(track);
  return {
    window: { startFrame: 273, endFrame: 570 },
    keyFrames: { ...frames, address: [294, 308] },
    times,
    metrics,
    checks,
    score,
    frames: {},
    live,
    ball: { address: [371, 1473], track: [], colour: 'yellow' },
    ballFlight: [],
    clubPath: null,
    impactSource,
    confidence: { level: 'normal', scale: 'normal', impact: impactConfidence },
    scaleMethod: 'upright',
  };
}

function analysisOf(swings: DeepSwing[], over: Partial<DeepAnalysis> = {}): DeepAnalysis {
  return {
    clipId: 1,
    createdAt: '2026-12-14T12:00:00.000Z',
    pipelineVersion: 1,
    inputs: { heightCm: 175, handedness: 'left', fps: 30, frameSize: { width: 1080, height: 1920 } },
    swings,
    coaching: null,
    club: { status: 'done', model: 'm', inputTokens: 1, outputTokens: 1 },
    coach: { status: 'pending', model: null, inputTokens: 0, outputTokens: 0 },
    costCents: 0,
    ...over,
  };
}

// Midday UTC is 13 December in every time zone from UTC−11 to UTC+11, Melbourne's summer included.
const clip = { club: '7-iron', createdAt: '2026-12-13T12:00:00.000Z' };
const coaching: NonNullable<DeepAnalysis['coaching']> = {
  strongPoints: [
    { checkKey: 'setupBend', title: 'Good set-up', text: 'You bend over like the pros.' },
    { checkKey: 'headSteady', title: 'Still head', text: 'Your head stays still.' },
  ],
  mainFix: { checkKey: 'downswingTime', title: 'Swing down faster', text: 'Coming down took 1.1 s.' },
  drills: [
    { name: 'One-two', how: 'Count it.', reps: '3 sets of 10 balls', libraryDrillId: 'none' },
    { name: 'Whoosh', how: 'Swing the club upside down.', reps: '3 sets of 10 swings', libraryDrillId: 'none' },
    { name: 'Hold the finish', how: 'Hold it for 3 seconds.', reps: '2 sets of 10 balls', libraryDrillId: 'none' },
  ],
  howToCheck: 'Film again: coming down should take under 0.5 s.',
  styleMatch: { player: 'none', why: '' },
};

describe('the report’s heading (spec 12: name, Golf, the date day first, the score)', () => {
  it('names the player and gives the date of the swing, day first, with the club and hand', () => {
    const m = reportModel(analysisOf([goldenSwing()]), { name: 'Sam' }, clip);
    expect(m.title).toBe('Sam');
    expect(m.subtitle).toBe('Golf · Sunday 13 December 2026 · 7-iron · left-handed');
    expect(m.score).toBe(3);
    // The PDF's file name comes from the page title.
    expect(m.fileTitle).toBe('Sam - Golf player report - 13 December 2026');
  });
  it('says "Your swing" when there is no name, and leaves the name out of the file name', () => {
    const m = reportModel(analysisOf([goldenSwing()]), { name: '  ' }, clip);
    expect(m.title).toBe('Your swing');
    expect(m.fileTitle).toBe('Golf player report - 13 December 2026');
  });
  it('reports the best swing when the clip has several (spec 6.9), and says so', () => {
    const worse = goldenSwing();
    const better = goldenSwing();
    const checks: CheckResults = { ...better.checks, downswingTime: true, tempo: true };
    better.checks = checks;
    better.score = 5;
    const m = reportModel(analysisOf([worse, better]), { name: 'Sam' }, clip);
    expect(m.swingIndex).toBe(1);
    expect(m.score).toBe(5);
    expect(m.subtitle).toBe('Golf · Sunday 13 December 2026 · 7-iron · left-handed · best of 2 swings');
    expect(m.rows.find((r) => r.key === 'tempo')?.result).toBe('Good');
  });
});

describe('the table against the pros (spec 12)', () => {
  it('has the nine checks in order, with the results page’s numbers and Good or Work on in words', () => {
    const swing = goldenSwing();
    const m = reportModel(analysisOf([swing]), { name: 'Sam' }, clip);
    const values = checkValues(swing.metrics);
    expect(m.rows.map((r) => r.key)).toEqual(BENCHMARKS.map((b) => b.key));
    for (const [i, b] of BENCHMARKS.entries()) {
      const row = m.rows[i];
      expect(row.label).toBe(b.label);
      expect(row.you).toBe(keepUnit(formatValue(b.key, values[b.key])));
      expect(row.average).toBe(keepUnit(b.average));
      expect(row.pro).toBe(keepUnit(b.pro));
      expect(row.good).toBe(swing.checks[b.key]);
      expect(row.result).toBe(swing.checks[b.key] ? 'Good' : 'Work on');
      expect(row.rough).toBe(b.confidence === 'low');
    }
    expect(m.rows.filter((r) => r.good).map((r) => r.key)).toEqual(['setupBend', 'headSteady', 'trailKneeLoads']);
  });
  it('gives the swing’s back and down times for the chart', () => {
    const swing = goldenSwing();
    const m = reportModel(analysisOf([swing]), { name: 'Sam' }, clip);
    expect(m.timing).toEqual({ backswingS: swing.metrics.backswingS, downswingS: swing.metrics.downswingS });
  });
});

describe('the three stills (spec 12)', () => {
  it('numbers them and gives each its time, the same times as the results page', () => {
    const m = reportModel(analysisOf([goldenSwing()]), { name: 'Sam' }, clip);
    expect(m.stills).toEqual([
      { name: 'Set-up', frame: 301, caption: '1. Set-up · 10.03 s' },
      { name: 'Top', frame: 377, caption: '2. Top · 12.57 s' },
      { name: 'Impact', frame: 412, caption: '3. Impact · 13.75 s' },
    ]);
  });

  it('keeps the feet, the ball and the club’s path up to impact in the picture, but not the club after it', () => {
    const at = (frame: number, p: Pt) => Array.from({ length: 21 }, (_, i) => (i === frame ? p : null));
    const swing = {
      window: { startFrame: 0, endFrame: 20 },
      keyFrames: { address: [2, 4], takeaway: 5, top: 10, downswingStart: 11, impact: 15, finish: 18 },
      frames: {
        left_ankle: at(3, [400, 1800]),
        right_ankle: at(10, [500, 1810]),
        nose: at(15, [450, 900]),
      },
      ball: { address: [300, 1820], track: [], colour: 'yellow' },
      clubPath: {
        marks: [],
        segments: [{ startFrame: 5, points: Array.from({ length: 15 }, (_, i): Pt => (5 + i <= 15 ? [100 + i, 200 + i] : [9999, 9999])) }],
      },
    } as unknown as DeepSwing;
    const points = reportStillPoints(swing);
    expect(points).toContainEqual([400, 1800]);
    expect(points).toContainEqual([500, 1810]);
    expect(points).toContainEqual([450, 900]);
    expect(points).toContainEqual([300, 1820]);
    expect(points).toContainEqual([100, 200]);
    expect(points).toContainEqual([110, 210]);
    expect(points.some((p) => p[0] === 9999)).toBe(false);
  });
});

describe('the coaching at the bottom (spec 12)', () => {
  it('shows Claude’s coaching once it has passed the checks', () => {
    const m = reportModel(analysisOf([goldenSwing()], { coaching, coach: { status: 'done', model: 'm', inputTokens: 1, outputTokens: 1 } }), { name: 'Sam' }, clip);
    expect(m.coaching).toEqual({ kind: 'ready', coaching });
  });
  it('says why there is no coaching, in plain words', () => {
    const failed = reportModel(
      analysisOf([goldenSwing()], { coach: { status: 'failed', model: null, inputTokens: 0, outputTokens: 0, message: 'All nine checks passed.' } }),
      { name: 'Sam' },
      clip,
    );
    expect(failed.coaching).toEqual({ kind: 'missing', text: 'All nine checks passed.' });
    const pending = reportModel(analysisOf([goldenSwing()]), { name: 'Sam' }, clip);
    expect(pending.coaching.kind).toBe('missing');
    expect(pending.coaching.kind === 'missing' && pending.coaching.text).toContain('Finish when online');
  });
});

describe('the footer (spec 12: a one-line method note and the sources)', () => {
  it('says how it was measured, with the golfer’s height', () => {
    const m = reportModel(analysisOf([goldenSwing()]), { name: 'Sam' }, clip);
    expect(m.method).toContain('175 cm');
    expect(m.method).toContain('hip turn is rough');
  });
  it('lists every source by a short name with its link, and the date they were looked up', () => {
    const m = reportModel(analysisOf([goldenSwing()]), { name: 'Sam' }, clip);
    expect(m.sources.map((s) => s.url)).toEqual(Object.values(BENCHMARK_SOURCES).map((s) => s.url));
    expect(new Set(m.sources.map((s) => s.label)).size).toBe(m.sources.length);
    expect(m.sources.every((s) => s.label.length > 0 && s.label.length <= 24)).toBe(true);
    expect(m.sourcesDate).toBe('13/12/2026');
  });
});
