import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { GolfDB, db, setSetting } from './db';
import { exportBackup, importBackup } from './backup';
import { saveRound } from './actions';
import type { HoleEntry, Profile, Round } from '../domain/types';

const profile: Profile = {
  id: 'me',
  name: 'Sam',
  handedness: 'left',
  typicalScore: 104,
  stageReached: 1,
  selfReportedLeak: 'putting',
  slots: [{ day: 0, location: 'home', minutes: 10 }],
  createdAt: '2026-11-01T00:00:00.000Z',
  hcpFactor: 'men',
  bag: [{ id: '7i', name: '7-iron', carry: 135 }],
};

function round(date: string, perHole: number): Round {
  const holes: HoleEntry[] = Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4, strokes: perHole, putts: 2, tee: 'fairway', penalties: 0, chips: 0, bunkerShots: 0 }));
  return { date, courseId: 1, courseName: 'Albert Park', holes };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('database version 2', () => {
  it('keeps past scores in their own table', async () => {
    await db.scores.add({ date: '2026-09-01', courseId: 1, courseName: 'Albert Park', holes: 18, score: 101 });
    expect(await db.scores.count()).toBe(1);
  });

  it('keeps everything saved under version 1 when the phone upgrades', async () => {
    const name = 'upgrade-check';
    await Dexie.delete(name);
    // The database exactly as the first version of the app left it.
    const v1 = new Dexie(name);
    v1.version(1).stores({
      profile: 'id',
      courses: '++id, name',
      rounds: '++id, date',
      plans: 'weekStart',
      practice: '++id, date, weekStart, drillId',
      clips: '++id, createdAt',
      reviews: '++id, clipId, createdAt',
      settings: 'key',
    });
    await v1.table('profile').put({ ...profile, hcpFactor: undefined, bag: undefined });
    await v1.table('courses').add({ name: 'Albert Park', pars: Array(18).fill(4) });
    await v1.table('rounds').add(round('2026-10-04', 6));
    await v1.table('settings').put({ key: 'anthropicApiKey', value: 'sk-ant-kept' });
    v1.close();

    const upgraded = new GolfDB(name);
    try {
      await upgraded.open();
      expect(upgraded.verno).toBe(2);
      expect((await upgraded.profile.get('me'))?.typicalScore).toBe(104);
      expect(await upgraded.courses.count()).toBe(1);
      expect((await upgraded.rounds.toArray()).map((r) => r.date)).toEqual(['2026-10-04']);
      expect((await upgraded.settings.get('anthropicApiKey'))?.value).toBe('sk-ant-kept');
      await upgraded.scores.add({ date: '2026-09-01', courseId: 1, courseName: 'Albert Park', holes: 18, score: 101 });
      expect(await upgraded.scores.count()).toBe(1);
    } finally {
      upgraded.close();
      await Dexie.delete(name);
    }
  });
});

describe('backup', () => {
  it('includes past scores and the bag, and leaves out the API key', async () => {
    await db.profile.put(profile);
    await db.scores.add({ date: '2026-09-01', courseId: 1, courseName: 'Albert Park', holes: 18, score: 101 });
    await setSetting('anthropicApiKey', 'sk-ant-secret');
    const data = JSON.parse(await exportBackup());
    expect(data.version).toBe(2);
    expect(data.scores).toHaveLength(1);
    expect(data.profile[0].bag).toEqual(profile.bag);
    expect(JSON.stringify(data)).not.toContain('sk-ant-secret');
  });

  it('restores past scores from a version 2 backup', async () => {
    await db.scores.add({ date: '2026-09-01', courseId: 1, courseName: 'Albert Park', holes: 18, score: 101 });
    const text = await exportBackup();
    await db.scores.clear();
    await importBackup(text);
    expect(await db.scores.count()).toBe(1);
  });

  it('still reads a version 1 backup, which has no past scores', async () => {
    await db.scores.add({ date: '2026-09-01', courseId: 1, courseName: 'Albert Park', holes: 18, score: 101 });
    const v1 = JSON.stringify({ app: 'golf-improver', version: 1, profile: [profile], courses: [], rounds: [], plans: [], practice: [], reviews: [], settings: [] });
    await importBackup(v1);
    expect(await db.profile.count()).toBe(1);
    expect(await db.scores.count()).toBe(0);
  });

  it("refuses another app's file by the app's name, and keeps what's on the phone", async () => {
    await db.scores.add({ date: '2026-09-01', courseId: 1, courseName: 'Albert Park', holes: 18, score: 101 });
    const other = JSON.stringify({ app: 'something-else', version: 1, profile: [], scores: [] });
    await expect(importBackup(other)).rejects.toThrow('This file is not a Circled backup.');
    expect(await db.scores.count()).toBe(1);
  });

  it('refuses a file that is not a backup at all with the same plain message', async () => {
    await expect(importBackup('PK\u0003\u0004 not json')).rejects.toThrow('This file is not a Circled backup.');
  });
});

describe('saving a round', () => {
  it('reports the honour board lines the round earned', async () => {
    await db.profile.put(profile);
    await saveRound(round('2026-10-01', 6)); // 108
    const { honours } = await saveRound(round('2026-10-08', 5)); // 90: under 100 and a new low
    expect(honours.map((h) => h.key).sort()).toEqual(['low18', 'under100']);
  });
});
