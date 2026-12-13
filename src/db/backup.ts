import { APP_NAME } from '../brand';
import type { DeepAnalysis, SwingReview } from '../domain/types';
import { db } from './db';

export const BACKUP_VERSION = 3;
/** The tag keeps the app's first name, so backups made before the rename still restore. */
const BACKUP_APP = 'golf-improver';
const NOT_A_BACKUP = `This file is not a ${APP_NAME} backup.`;
const SECRET_KEYS = new Set(['anthropicApiKey']);

/** Export everything except video/photo files and the API key, as JSON text. */
export async function exportBackup(): Promise<string> {
  const [profile, courses, rounds, plans, practice, reviews, settings, clips, scores, analyses] = await Promise.all([
    db.profile.toArray(),
    db.courses.toArray(),
    db.rounds.toArray(),
    db.plans.toArray(),
    db.practice.toArray(),
    db.reviews.toArray(),
    db.settings.toArray(),
    db.clips.toArray(),
    db.scores.toArray(),
    db.analyses.toArray(),
  ]);
  return JSON.stringify(
    {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      profile,
      courses,
      rounds,
      plans,
      practice,
      reviews,
      scores,
      analyses,
      settings: settings.filter((s) => !SECRET_KEYS.has(s.key)),
      // Clip details without the media itself; download videos separately.
      clips: clips.map(({ blob: _blob, ...rest }) => rest),
    },
    null,
    2,
  );
}

/** Replace all data (except saved videos and the API key) with a backup. */
export async function importBackup(text: string): Promise<void> {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(NOT_A_BACKUP);
  }
  if (data?.app !== BACKUP_APP) throw new Error(NOT_A_BACKUP);
  // Backups hold no videos, so AI reviews and deep analyses come back only for swings still on this
  // phone: on a new or wiped phone clip numbers start again at 1, and a restored one would turn up on
  // the next swing filmed there.
  const clipsHere = new Set(await db.clips.toCollection().primaryKeys());
  const onThisPhone = <T extends { clipId: number }>(rows: T[] | undefined): T[] => (rows ?? []).filter((r) => clipsHere.has(r.clipId));
  await db.transaction('rw', [db.profile, db.courses, db.rounds, db.plans, db.practice, db.reviews, db.settings, db.scores, db.analyses], async () => {
    await Promise.all([
      db.profile.clear(),
      db.courses.clear(),
      db.rounds.clear(),
      db.plans.clear(),
      db.practice.clear(),
      db.reviews.clear(),
      db.scores.clear(),
      db.analyses.clear(),
    ]);
    await db.profile.bulkPut(data.profile ?? []);
    await db.courses.bulkPut(data.courses ?? []);
    await db.rounds.bulkPut(data.rounds ?? []);
    await db.plans.bulkPut(data.plans ?? []);
    await db.practice.bulkPut(data.practice ?? []);
    await db.reviews.bulkPut(onThisPhone<SwingReview>(data.reviews));
    // Version 1 backups have no past scores; versions 1–2 have no deep analyses.
    await db.scores.bulkPut(data.scores ?? []);
    await db.analyses.bulkPut(onThisPhone<DeepAnalysis>(data.analyses));
    for (const s of data.settings ?? []) if (!SECRET_KEYS.has(s.key)) await db.settings.put(s);
  });
}

export function downloadText(filename: string, text: string, type = 'application/json') {
  downloadBlob(filename, new Blob([text], { type }));
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
