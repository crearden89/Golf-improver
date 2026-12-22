import { db } from './db';
import type { DeepAnalysis, PracticeLog, Profile, Round, WeekPlan } from '../domain/types';
import { replaceResults } from '../domain/deepRuns';
import { chooseFocus } from '../domain/focus';
import { buildWeekPlan, isoDate, weekStartOf } from '../domain/planner';
import { nextStage } from '../domain/stages';
import { newHonoursForRound, type Honour } from '../domain/honours';

export async function getProfile(): Promise<Profile | undefined> {
  return db.profile.get('me');
}

/** Build a plan for a week from the profile and the latest rounds, keeping any sessions already done. */
export async function rebuildPlan(weekStart: string, opts: { busy?: boolean; extraDrillIds?: string[] } = {}): Promise<WeekPlan | undefined> {
  const profile = await getProfile();
  if (!profile) return undefined;
  const rounds = await db.rounds.toArray();
  const existing = await db.plans.get(weekStart);
  const focus = chooseFocus(rounds, profile.stageReached, profile.selfReportedLeak);
  const plan = buildWeekPlan({
    weekStart,
    slots: profile.slots,
    stage: profile.stageReached,
    focus: focus.primary,
    secondFocus: focus.secondary,
    busy: opts.busy ?? existing?.busy ?? false,
    extraDrillIds: opts.extraDrillIds ?? existing?.extraDrillIds ?? [],
  });
  if (existing) {
    // Keep completed sessions as they were.
    const doneByKey = new Map(existing.sessions.filter((s) => s.done).map((s) => [s.key, s]));
    plan.sessions = plan.sessions.map((s) => doneByKey.get(s.key) ?? s);
    for (const done of doneByKey.values()) if (!plan.sessions.some((s) => s.key === done.key)) plan.sessions.push(done);
    plan.sessions.sort((a, b) => a.day - b.day);
  }
  await db.plans.put(plan);
  return plan;
}

export async function ensureCurrentPlan(today = new Date()): Promise<WeekPlan | undefined> {
  const ws = weekStartOf(today);
  return (await db.plans.get(ws)) ?? rebuildPlan(ws);
}

export async function setBusyWeek(busy: boolean, today = new Date()) {
  return rebuildPlan(weekStartOf(today), { busy });
}

/** Save a round, update the stage (never down), refresh this week's focus, and report new honour board lines. */
export async function saveRound(round: Round): Promise<{ id: number; promotedTo?: number; honours: Honour[] }> {
  const id = (await db.rounds.put(round)) as number;
  const profile = await getProfile();
  const rounds = await db.rounds.toArray();
  const honours = newHonoursForRound(rounds, id);
  let promotedTo: number | undefined;
  if (profile) {
    const stage = nextStage(rounds, profile.stageReached);
    if (stage > profile.stageReached) {
      promotedTo = stage;
      await db.profile.update('me', { stageReached: stage });
    }
    await rebuildPlan(weekStartOf(new Date()));
  }
  return { id, promotedTo, honours };
}

export async function deleteRound(id: number) {
  await db.rounds.delete(id);
  await rebuildPlan(weekStartOf(new Date()));
}

/** Delete a saved clip with its AI reviews and its deep analysis, all or nothing. */
export async function deleteClip(id: number) {
  await db.transaction('rw', [db.clips, db.reviews, db.analyses], async () => {
    await db.reviews.where('clipId').equals(id).delete();
    await db.analyses.where('clipId').equals(id).delete();
    await db.clips.delete(id);
  });
}

/**
 * Save a deep analysis. A clip keeps only its latest one: Run again replaces the
 * earlier result (spec "User flow" 4), all or nothing, once Claude has finished the new one (deepRuns.ts).
 */
export async function saveAnalysis(analysis: DeepAnalysis): Promise<number> {
  return db.transaction('rw', db.analyses, async () => {
    // Asked afresh each time: first() leaves a Dexie query limited to one row.
    const ofClip = () => db.analyses.where('clipId').equals(analysis.clipId);
    const saved = await ofClip().first();
    await ofClip().delete();
    return (await db.analyses.add(replaceResults(analysis, saved))) as number;
  });
}

export async function logPractice(log: Omit<PracticeLog, 'id' | 'weekStart'>): Promise<number> {
  const weekStart = weekStartOf(new Date(log.date + 'T12:00:00'));
  const id = (await db.practice.add({ ...log, weekStart })) as number;
  if (log.sessionKey) {
    const plan = await db.plans.get(weekStart);
    if (plan) {
      plan.sessions = plan.sessions.map((s) => (s.key === log.sessionKey ? { ...s, done: true, logId: id } : s));
      await db.plans.put(plan);
    }
  }
  return id;
}

/** Add a drill (from a swing review) into this week's plan. */
export async function addDrillToWeek(drillId: string) {
  const ws = weekStartOf(new Date());
  const plan = await ensureCurrentPlan();
  const extra = Array.from(new Set([...(plan?.extraDrillIds ?? []), drillId]));
  return rebuildPlan(ws, { extraDrillIds: extra });
}

export function todayIso(): string {
  return isoDate(new Date());
}
