import Dexie, { type EntityTable } from 'dexie';
import type { Course, DeepAnalysis, PastScore, PracticeLog, Profile, Round, Setting, SwingClip, SwingReview, WeekPlan } from '../domain/types';

export class GolfDB extends Dexie {
  profile!: EntityTable<Profile, 'id'>;
  courses!: EntityTable<Course, 'id'>;
  rounds!: EntityTable<Round, 'id'>;
  plans!: EntityTable<WeekPlan, 'weekStart'>;
  practice!: EntityTable<PracticeLog, 'id'>;
  clips!: EntityTable<SwingClip, 'id'>;
  reviews!: EntityTable<SwingReview, 'id'>;
  settings!: EntityTable<Setting, 'key'>;
  /** Scores typed in from old scorecards, for the handicap. */
  scores!: EntityTable<PastScore, 'id'>;
  /** Deep analysis results, one per clip (spec "Data model"). */
  analyses!: EntityTable<DeepAnalysis, 'id'>;

  // The app's first name: renaming the database would leave everyone's data behind.
  constructor(name = 'golf-improver') {
    super(name);
    this.version(1).stores({
      profile: 'id',
      courses: '++id, name',
      rounds: '++id, date',
      plans: 'weekStart',
      practice: '++id, date, weekStart, drillId',
      clips: '++id, createdAt',
      reviews: '++id, clipId, createdAt',
      settings: 'key',
    });
    // Version 2: past scores for the unofficial handicap. Existing data is kept as it is.
    this.version(2).stores({ scores: '++id, date' });
    // Version 3: Deep analysis results. Versions 1–2 stores are unchanged, so nothing is moved or lost.
    this.version(3).stores({ analyses: '++id, clipId, createdAt' });
  }
}

export const db = new GolfDB();

export async function getSetting(key: string): Promise<string | undefined> {
  return (await db.settings.get(key))?.value;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db.settings.put({ key, value });
}

/** Ask the browser not to clear our data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    /* not supported */
  }
  return false;
}
