import type { DeepAnalysis } from '../domain/types';
import { PIPELINE_VERSION } from '../ai/deepAnalysis/run';
import { hasOlderSteps } from '../ai/deepAnalysis/claudeSteps';

/** Said beside Run again when these results came from an older version, so the golfer knows what a new run adds. */
export function OlderResults({ analysis }: { analysis: DeepAnalysis }) {
  if (!hasOlderSteps(analysis, PIPELINE_VERSION)) return null;
  return (
    <p className="mt-1.5 text-sm">
      Deep analysis has been updated since this run. Run it again and Claude gets sharper pictures to mark the club, and looks at your swing before it writes your coaching.
    </p>
  );
}
