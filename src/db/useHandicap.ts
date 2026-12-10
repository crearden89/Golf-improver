import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { buildHandicapRecord } from '../domain/handicap';
import { handicapInputs } from '../domain/handicapData';

/** The unofficial handicap, worked out from the rounds, past scores and course ratings on this phone. */
export function useHandicap() {
  const rounds = useLiveQuery(() => db.rounds.toArray(), []);
  const scores = useLiveQuery(() => db.scores.toArray(), []);
  const courses = useLiveQuery(() => db.courses.orderBy('name').toArray(), []);
  const profile = useLiveQuery(() => db.profile.get('me').then((p) => p ?? null), []);
  return useMemo(() => {
    if (!rounds || !scores || !courses || profile === undefined) return undefined;
    const { inputs, missing } = handicapInputs(rounds, scores, courses);
    const factor = profile?.hcpFactor ?? null;
    return { inputs, missing, factor, courses, scores, rounds, record: buildHandicapRecord(inputs, factor) };
  }, [rounds, scores, courses, profile]);
}
