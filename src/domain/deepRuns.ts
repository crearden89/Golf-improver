/**
 * Running a clip's Deep analysis again (spec "User flow" 4, as changed by the upgrade design). A clip
 * keeps its latest results, but a new run that stops before Claude has finished doesn't replace them
 * yet: at the spend limit or with no signal, the golfer would lose coaching they paid for and get
 * nothing back. The new run waits with the earlier results inside it. The pages show those, and
 * offer to finish the new one.
 */
import type { DeepAnalysis } from './types';

/** Asked before Run again, on the swing's page and the results page. */
export const RUN_AGAIN_CONFIRM = 'Run deep analysis again? Your results stay until the new ones are ready, then the new ones replace them.';

/** Coaching still to come: not written yet, or left out because it didn't match the numbers (spec 10). A step that ended with no model had nothing to ask Claude. */
const needsCoaching = ({ coach }: DeepAnalysis): boolean => coach.status === 'pending' || (coach.status === 'failed' && coach.model !== null);

/** Whether this run is still missing something from Claude that the earlier results have. */
const missing = (run: DeepAnalysis, earlier: DeepAnalysis): boolean =>
  (run.club.status !== 'done' && earlier.club.status === 'done') || (needsCoaching(run) && earlier.coach.status === 'done');

/** The results to show for a clip: the earlier ones while a new run is waiting for Claude. */
export const resultsToShow = (saved: DeepAnalysis): DeepAnalysis => (saved.earlier && missing(saved, saved.earlier) ? saved.earlier : saved);

function withoutEarlier(a: DeepAnalysis): DeepAnalysis {
  const { earlier: _earlier, ...run } = a;
  return run;
}

/**
 * What to save when a run ends, over what the clip has now. Only results the golfer could be looking
 * at are kept, so running again twice doesn't stack runs up.
 */
export function replaceResults(next: DeepAnalysis, saved: DeepAnalysis | undefined): DeepAnalysis {
  const run = withoutEarlier(next);
  const earlier = saved && withoutEarlier(resultsToShow(saved));
  if (!earlier || !missing(run, earlier)) return run;
  // Coaching that didn't match goes back to waiting, so Finish when online can ask Claude to write it again.
  return { ...run, coach: needsCoaching(run) ? { ...run.coach, status: 'pending' } : run.coach, earlier };
}
