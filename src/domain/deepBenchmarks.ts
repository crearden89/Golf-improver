import type { CheckKey } from '../ai/deepAnalysis/prompts';

/**
 * Pass rules and reference values for the nine Deep analysis checks (spec 7 and 9), copied from
 * docs/deep-analysis/benchmarks.json. They are built in so an analysis never needs a web search.
 * Review once a year.
 */
export const BENCHMARKS_RETRIEVED = '2026-12-13';

export const BENCHMARK_NOTE =
  'Pro and average-player figures are approximate and come from coaching sources, not from one lab. Angles measured from a phone video are approximate.';

export type BenchmarkUnit = 'deg' | 'cm' | 's' | 'ratio';

/** short: the source's name in the player report's footer (spec 12), where the full titles don't fit. */
export const BENCHMARK_SOURCES = {
  'tpi-timing': {
    short: 'TPI swing timing',
    title: 'TPI: Measuring the timing of the golf swing from video (3:1 tour driver ratio)',
    url: 'https://www.mytpi.com/articles/biomechanics/measuring-the-timing-of-the-golf-swing-from-video',
  },
  'tour-tempo': {
    short: 'Tour Tempo',
    title: 'Tour Tempo (John Novosel): 27/9, 24/8, 21/7 frame ratios',
    url: 'https://practical-golf.com/swing-tempo',
  },
  'golf-com-tempo': {
    short: 'GOLF.com tempo',
    title: 'GOLF.com: tour backswing about 0.75 s, downswing about 0.25 s',
    url: 'https://golf.com/instruction/why-golf-swing-tempo-keys-distance/',
  },
  'grober-tempo': {
    short: 'Grober, Yale',
    title: 'Grober (Yale): Measuring tempo, rhythm and timing; 25-handicap 830 ms back, 433 ms down',
    url: 'https://arxiv.org/pdf/1001.1137',
  },
  'garmin-tempo': {
    short: 'Garmin TruSwing',
    title: 'Garmin TruSwing: 3.0 tempo, e.g. 0.7/0.23 s or 1.2/0.4 s',
    url: 'https://www8.garmin.com/manuals/webhelp/truswing/EN-GB/GUID-CC3A61DE-E455-4192-9DA6-C8B0B4EC4A07.html',
  },
  'golftec-forward-bend': {
    short: 'GOLFTEC posture',
    title: 'GOLFTEC via GOLF.com: tour players about 40° forward bend at address',
    url: 'https://golf.com/instruction/key-relationship-maintain-posture-golftec',
  },
  'tpi-early-extension': {
    short: 'TPI early extension',
    title: 'TPI: 67% of 90,000+ screened golfers early extend',
    url: 'https://www.mytpi.com/articles/swing/early-extension-swing-characteristic',
  },
  'golftec-hip-turn': {
    short: 'GOLFTEC hip turn',
    title: 'GOLFTEC: about 45° hip turn at the top; 36° open at impact (tour) vs 19.5°',
    url: 'https://golftec.com/blog-posts/1-swing-lighter-turn-more-and-hit-it-farther',
  },
  'golftec-trail-knee': {
    short: 'GOLFTEC trail knee',
    title: 'GOLFTEC via GOLF.com: trail knee 8° straighter at the top adds turn',
    url: 'https://golf.com/instruction/lower-body-shoulder-turn-golftec/',
  },
  'head-movement-study': {
    short: 'Head movement study',
    title: 'Kinematic analysis by skill level: lateral head movement at impact 31 mm vs 52 mm',
    url: 'https://ojs.ub.uni-konstanz.de/cpa/article/view/1991/1859',
  },
} as const;

export type BenchmarkSourceKey = keyof typeof BENCHMARK_SOURCES;

export interface Benchmark {
  key: CheckKey;
  /** Plain words shown to the golfer. */
  label: string;
  unit: BenchmarkUnit;
  /** The check passes when min ≤ value ≤ max; a missing limit is open. */
  min?: number;
  max?: number;
  pro: string;
  average: string;
  sources: BenchmarkSourceKey[];
  /** Low for the hip checks: hip turn from a phone video is rough (spec 6). */
  confidence: 'normal' | 'low';
  caveat?: string;
}

export const BENCHMARKS: readonly Benchmark[] = [
  {
    key: 'setupBend',
    label: 'Bend over at the start',
    unit: 'deg',
    min: 30,
    max: 45,
    pro: 'about 40°',
    average: 'about 40°',
    sources: ['golftec-forward-bend'],
    confidence: 'normal',
  },
  {
    key: 'headSteady',
    label: 'Head stays still',
    unit: 'cm',
    max: 5,
    pro: 'about 3 cm',
    average: 'about 5 cm',
    sources: ['head-movement-study'],
    confidence: 'normal',
    caveat: 'The study measured movement toward the target; this view measures toward and away from the ball, and up and down.',
  },
  {
    key: 'trailKneeLoads',
    label: 'Back knee straightens going back',
    unit: 'deg',
    min: 5,
    pro: 'about 8°',
    average: 'a little',
    sources: ['golftec-trail-knee'],
    confidence: 'normal',
  },
  {
    key: 'backswingTime',
    label: 'Time to swing back',
    unit: 's',
    max: 1.2,
    pro: '0.75 to 0.9 s',
    average: 'about 0.8 s',
    sources: ['tpi-timing', 'golf-com-tempo', 'grober-tempo', 'garmin-tempo'],
    confidence: 'normal',
  },
  {
    key: 'downswingTime',
    label: 'Time to swing down',
    unit: 's',
    max: 0.5,
    pro: '0.25 to 0.3 s',
    average: 'about 0.4 s',
    sources: ['golf-com-tempo', 'grober-tempo'],
    confidence: 'normal',
  },
  {
    key: 'tempo',
    label: 'Rhythm (back time divided by down time)',
    unit: 'ratio',
    min: 2.5,
    max: 3.5,
    pro: '3 to 1',
    average: 'about 2 to 1',
    sources: ['tpi-timing', 'tour-tempo', 'grober-tempo'],
    confidence: 'normal',
  },
  {
    key: 'postureHeld',
    label: 'Stay bent over until you hit',
    unit: 'deg',
    max: 5,
    pro: 'stay bent',
    average: 'most stand up',
    sources: ['tpi-early-extension', 'golftec-forward-bend'],
    confidence: 'normal',
  },
  {
    key: 'hipTurnBack',
    label: 'Hips turn going back',
    unit: 'deg',
    min: 35,
    pro: 'about 45°',
    average: 'less than pros',
    sources: ['golftec-hip-turn'],
    confidence: 'low',
  },
  {
    key: 'hipsOpenAtImpact',
    label: 'Hips face the target when you hit',
    unit: 'deg',
    min: 25,
    pro: 'about 36°',
    average: 'about 20°',
    sources: ['golftec-hip-turn'],
    confidence: 'low',
  },
];

/**
 * A pro's swing time for the timing chart (spec 11 and 12): the middle of the pro ranges above
 * (back 0.75 to 0.9 s, down 0.25 to 0.3 s), which keeps the tour rhythm of 3 to 1.
 */
export const PRO_TIMING = { backswingS: 0.825, downswingS: 0.275 } as const;

export function benchmarkFor(key: CheckKey): Benchmark {
  const b = BENCHMARKS.find((x) => x.key === key);
  if (!b) throw new Error(`No benchmark for ${key}`);
  return b;
}
