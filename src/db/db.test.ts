import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting } from './db';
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
