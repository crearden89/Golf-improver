/**
 * What the one-page player report shows (spec 12), worked out from a saved analysis so the page
 * only has to lay it out. It reports the best swing (spec 6.9): the one Claude marked and coached.
 */
import type { CheckKey } from '../ai/deepAnalysis/prompts';
import { BENCHMARKS, BENCHMARKS_RETRIEVED, BENCHMARK_SOURCES } from '../domain/deepBenchmarks';
import { formatValue, rankSwings } from '../domain/deepChecks';
import { checkValues, type Pt } from '../domain/deepMetrics';
import { clubAt } from '../domain/deepPlayback';
import type { DeepAnalysis, DeepCoaching, DeepSwing, Profile, SwingClip } from '../domain/types';
import { fmtDayMonthYear, fmtLong, fmtShort, keepUnit } from '../format';
import { keyStills, pointsAt } from './overlay';

export interface ReportRow {
  key: CheckKey;
  label: string;
  /** Hip turn from a phone video is always rough (spec 6). */
  rough: boolean;
  you: string;
  average: string;
  pro: string;
  good: boolean;
  /** spec 12: the result in words as well as a mark. */
  result: 'Good' | 'Work on';
}

export interface ReportStill {
  name: 'Set-up' | 'Top' | 'Impact';
  frame: number;
  caption: string;
}

export type ReportCoaching = { kind: 'ready'; coaching: DeepCoaching } | { kind: 'missing'; text: string };

export interface ReportModel {
  /** Which swing of the clip the report is about. */
  swingIndex: number;
  title: string;
  subtitle: string;
  score: number;
  rows: ReportRow[];
  stills: ReportStill[];
  timing: { backswingS: number; downswingS: number };
  coaching: ReportCoaching;
  method: string;
  sources: { label: string; url: string }[];
  sourcesDate: string;
  /** The page title while the report is open: browsers name the saved PDF after it. */
  fileTitle: string;
}

const PENDING_TEXT = 'Your coaching isn’t written yet. Open this analysis in the app and tap Finish when online.';
const LEFT_OUT_TEXT = 'Claude’s coaching didn’t match your numbers, so it was left out. The numbers above still stand.';

export function reportModel(analysis: DeepAnalysis, profile: Pick<Profile, 'name'>, clip: Pick<SwingClip, 'club' | 'createdAt'>): ReportModel {
  const { swings } = analysis;
  const swingIndex = rankSwings(swings.map((s) => ({ values: checkValues(s.metrics), checks: s.checks })))?.best ?? 0;
  const swing = swings[swingIndex];
  const { fps, handedness, heightCm } = analysis.inputs;
  const name = profile.name.trim();
  const values = checkValues(swing.metrics);

  const rows = BENCHMARKS.map(
    (b): ReportRow => ({
      key: b.key,
      label: b.label,
      rough: b.confidence === 'low',
      you: keepUnit(formatValue(b.key, values[b.key])),
      average: keepUnit(b.average),
      pro: keepUnit(b.pro),
      good: swing.checks[b.key],
      result: swing.checks[b.key] ? 'Good' : 'Work on',
    }),
  );

  // The same times as the tracking check on the results page: impact and the top from their
  // measured times, set-up from its frame.
  const stills = keyStills(swing).map((s, i): ReportStill => {
    const t = s.name === 'Impact' ? swing.times.impact : s.name === 'Top' ? swing.times.top : s.frame / fps;
    return { name: s.name, frame: s.frame, caption: `${i + 1}. ${s.name} · ${t.toFixed(2)} s` };
  });

  let coaching: ReportCoaching;
  if (analysis.coaching) coaching = { kind: 'ready', coaching: analysis.coaching };
  else if (analysis.coach.status === 'failed') coaching = { kind: 'missing', text: analysis.coach.message ?? LEFT_OUT_TEXT };
  else coaching = { kind: 'missing', text: PENDING_TEXT };

  return {
    swingIndex,
    title: name || 'Your swing',
    subtitle: ['Golf', fmtLong(clip.createdAt), clip.club, `${handedness}-handed`, ...(swings.length > 1 ? [`best of ${swings.length} swings`] : [])].join(' · '),
    score: swing.score,
    rows,
    stills,
    timing: { backswingS: swing.metrics.backswingS, downswingS: swing.metrics.downswingS },
    coaching,
    method: `Measured on this phone from one video filmed from behind you, scaled to your height (${heightCm} cm). Angles from a video are close, not exact, and hip turn is rough.`,
    sources: Object.values(BENCHMARK_SOURCES).map((s) => ({ label: s.short, url: s.url })),
    sourcesDate: fmtShort(BENCHMARKS_RETRIEVED),
    fileTitle: `${name ? `${name} - ` : ''}Golf player report - ${fmtDayMonthYear(clip.createdAt)}`,
  };
}

/**
 * spec 12: what the report's stills must keep in the picture: the golfer at all three moments
 * (head to feet), the ball, and the club's path from takeaway to impact, which reaches well above
 * the golfer at the top.
 */
export function reportStillPoints(swing: DeepSwing): Pt[] {
  const body = keyStills(swing).flatMap((s) => Object.values(pointsAt(swing, s.frame)).filter((p): p is Pt => !!p));
  const ball = swing.ball.address ? [swing.ball.address] : [];
  return [...body, ...ball, ...clubAt(swing, swing.keyFrames.impact).lines.flat()];
}
