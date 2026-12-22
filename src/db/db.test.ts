import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { GolfDB, db, setSetting } from './db';
import { exportBackup, importBackup } from './backup';
import { deleteClip, saveAnalysis, saveRound } from './actions';
import { resultsToShow } from '../domain/deepRuns';
import type { DeepAnalysis, DeepSwing, HoleEntry, Profile, Round, SwingClip, SwingReview } from '../domain/types';
// Tests may read the golden files; the app never imports from docs/ (spec 13.1).
import landmarksRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.landmarks.json?raw';
import { analyseSwing, type SwingTrack } from '../domain/deepMetrics';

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

/** A saved analysis built from the golden swing's real numbers. */
function analysis(clipId: number): DeepAnalysis {
  const track = JSON.parse(landmarksRaw) as SwingTrack;
  const { times, frames, checks, score, impactSource, impactConfidence, live, ...metrics } = analyseSwing(track);
  const swing: DeepSwing = {
    window: { startFrame: 0, endFrame: 861 },
    keyFrames: { ...frames, address: [294, 308] },
    times,
    metrics,
    checks,
    score,
    frames: { left_wrist: [[812.3, 499.1], null] },
    live,
    ball: { address: [371.1, 1473.2], track: [[371.1, 1473.2], null], colour: 'yellow' },
    ballFlight: [{ frame: 413, pos: [377, 1446] }],
    clubPath: null,
    impactSource,
    confidence: { level: 'normal', scale: 'normal', impact: impactConfidence },
    scaleMethod: 'upright',
  };
  return {
    clipId,
    createdAt: '2026-12-13T05:00:00.000Z',
    pipelineVersion: 1,
    inputs: { heightCm: 183, handedness: 'left', fps: 30, frameSize: { width: 1080, height: 1920 } },
    swings: [swing],
    coaching: null,
    club: { status: 'pending', model: null, inputTokens: 0, outputTokens: 0 },
    coach: { status: 'pending', model: null, inputTokens: 0, outputTokens: 0 },
    costCents: 0,
  };
}

/** Save a clip and return its id. */
async function addClip(): Promise<number> {
  const clip: SwingClip = {
    createdAt: '2026-12-13T05:00:00.000Z',
    kind: 'video',
    blob: new Blob(['x']),
    mimeType: 'video/mp4',
    club: '7-iron',
    angle: 'downTheLine',
    startDirection: 'straight',
    curve: 'straight',
    strike: 'solid',
    note: '',
  };
  return (await db.clips.add(clip)) as number;
}

/** An AI swing review of the given clip. */
function review(clipId: number): SwingReview {
  return { clipId, createdAt: '2026-12-13T05:00:00.000Z', model: 'm', inputTokens: 1, outputTokens: 1, result: {} as never };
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
      expect(upgraded.verno).toBe(3);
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

describe('database version 3', () => {
  it('keeps everything saved under version 2 when the phone upgrades', async () => {
    const name = 'upgrade-check-v2';
    await Dexie.delete(name);
    // The database exactly as the second version of the app left it.
    const v2 = new Dexie(name);
    v2.version(1).stores({
      profile: 'id',
      courses: '++id, name',
      rounds: '++id, date',
      plans: 'weekStart',
      practice: '++id, date, weekStart, drillId',
      clips: '++id, createdAt',
      reviews: '++id, clipId, createdAt',
      settings: 'key',
    });
    v2.version(2).stores({ scores: '++id, date' });
    await v2.table('profile').put(profile);
    await v2.table('rounds').add(round('2026-10-04', 6));
    await v2.table('scores').add({ date: '2026-09-01', courseId: 1, courseName: 'Albert Park', holes: 18, score: 101 });
    await v2.table('settings').put({ key: 'anthropicApiKey', value: 'sk-ant-kept' });
    v2.close();

    const upgraded = new GolfDB(name);
    try {
      await upgraded.open();
      expect(upgraded.verno).toBe(3);
      expect((await upgraded.profile.get('me'))?.bag).toEqual(profile.bag);
      expect(await upgraded.rounds.count()).toBe(1);
      expect(await upgraded.scores.count()).toBe(1);
      expect((await upgraded.settings.get('anthropicApiKey'))?.value).toBe('sk-ant-kept');
      await upgraded.analyses.add(analysis(1));
      expect(await upgraded.analyses.count()).toBe(1);
    } finally {
      upgraded.close();
      await Dexie.delete(name);
    }
  });

  it("finds a clip's analysis by the clip", async () => {
    await db.analyses.add(analysis(7));
    const found = await db.analyses.where('clipId').equals(7).first();
    expect(found?.swings[0].score).toBe(3);
  });

  it('keeps the height on the profile', async () => {
    await db.profile.put({ ...profile, heightCm: 183 });
    expect((await db.profile.get('me'))?.heightCm).toBe(183);
  });
});

describe('saving a deep analysis', () => {
  it("replaces the clip's earlier analysis and leaves other clips' alone (spec user flow 4)", async () => {
    await saveAnalysis(analysis(5));
    await saveAnalysis(analysis(6));
    const again = { ...analysis(5), createdAt: '2026-12-14T05:00:00.000Z' };
    const id = await saveAnalysis(again);
    const kept = await db.analyses.where('clipId').equals(5).toArray();
    expect(kept.map((a) => a.createdAt)).toEqual(['2026-12-14T05:00:00.000Z']);
    expect(kept[0].id).toBe(id);
    expect(await db.analyses.where('clipId').equals(6).count()).toBe(1);
  });

  it("keeps a clip's coaching while a new run waits for Claude, in backups too, and replaces it when Claude has finished", async () => {
    const step = { status: 'done', model: 'm', inputTokens: 1, outputTokens: 1 } as const;
    const coaching = (howToCheck: string) => ({ howToCheck }) as unknown as DeepAnalysis['coaching'];
    const clipId = await addClip();
    await saveAnalysis({ ...analysis(clipId), club: step, coach: step, coaching: coaching('First run') });

    await saveAnalysis({ ...analysis(clipId), createdAt: '2026-12-22T05:00:00.000Z' });
    await importBackup(await exportBackup());
    const [waiting, ...others] = await db.analyses.where('clipId').equals(clipId).toArray();
    expect(others).toEqual([]);
    expect(waiting.coach.status).toBe('pending');
    expect(resultsToShow(waiting).coaching).toEqual(coaching('First run'));

    await saveAnalysis({ ...waiting, club: step, coach: step, coaching: coaching('Second run') });
    const [finished] = await db.analyses.where('clipId').equals(clipId).toArray();
    expect(finished.coaching).toEqual(coaching('Second run'));
    expect(finished.earlier).toBeUndefined();
    expect(finished.createdAt).toBe('2026-12-22T05:00:00.000Z');
  });
});

describe('deleting a clip', () => {
  it('also deletes its AI reviews and its deep analysis, and nothing else', async () => {
    const clip: SwingClip = {
      createdAt: '2026-12-13T05:00:00.000Z',
      kind: 'video',
      blob: new Blob(['x']),
      mimeType: 'video/mp4',
      club: '7-iron',
      angle: 'downTheLine',
      startDirection: 'straight',
      curve: 'straight',
      strike: 'solid',
      note: '',
    };
    // Copies: Dexie writes the new id back onto the object it was given.
    const id = (await db.clips.add({ ...clip })) as number;
    const other = (await db.clips.add({ ...clip })) as number;
    const review = { createdAt: clip.createdAt, model: 'm', inputTokens: 1, outputTokens: 1, result: {} as never };
    await db.reviews.bulkAdd([{ ...review, clipId: id }, { ...review, clipId: other }]);
    await db.analyses.bulkAdd([analysis(id), analysis(other)]);
    await deleteClip(id);
    expect(await db.clips.get(id)).toBeUndefined();
    expect(await db.reviews.where('clipId').equals(id).count()).toBe(0);
    expect(await db.analyses.where('clipId').equals(id).count()).toBe(0);
    expect(await db.clips.count()).toBe(1);
    expect(await db.reviews.count()).toBe(1);
    expect(await db.analyses.count()).toBe(1);
  });
});

describe('backup', () => {
  it('includes deep analyses, as version 3', async () => {
    await db.analyses.add(analysis(3));
    const data = JSON.parse(await exportBackup());
    expect(data.version).toBe(3);
    expect(data.analyses).toHaveLength(1);
  });

  it('restores deep analyses exactly, for swings still on this phone', async () => {
    const id = (await db.analyses.add(analysis(await addClip()))) as number;
    const before = await db.analyses.get(id);
    const text = await exportBackup();
    await db.analyses.clear();
    await importBackup(text);
    expect(await db.analyses.get(id)).toEqual(before);
  });

  it('leaves out an analysis whose swing isn’t on this phone, so a new swing never shows an old one’s results', async () => {
    // Backups hold no videos. On a new or wiped phone clip numbers start again at 1, so a restored
    // analysis would turn up on the next swing filmed there, lines and all.
    await db.analyses.add(analysis(await addClip()));
    const text = await exportBackup();
    await db.delete();
    await db.open();
    await importBackup(text);
    expect(await db.analyses.count()).toBe(0);
    const newSwing = await addClip();
    expect(await db.analyses.where('clipId').equals(newSwing).count()).toBe(0);
  });

  it('restores AI reviews exactly, for swings still on this phone', async () => {
    const id = (await db.reviews.add(review(await addClip()))) as number;
    const before = await db.reviews.get(id);
    const text = await exportBackup();
    await db.reviews.clear();
    await importBackup(text);
    expect(await db.reviews.get(id)).toEqual(before);
  });

  it('leaves out an AI review whose swing isn’t on this phone, so a new swing never shows an old one’s review', async () => {
    // Same cause as analyses: reviews are found by clip number, and a new or wiped phone numbers its
    // clips from 1 again, so a restored review would turn up on the next swing filmed there.
    await db.reviews.add(review(await addClip()));
    const text = await exportBackup();
    await db.delete();
    await db.open();
    await importBackup(text);
    expect(await db.reviews.count()).toBe(0);
    const newSwing = await addClip();
    expect(await db.reviews.where('clipId').equals(newSwing).count()).toBe(0);
  });

  it('still reads a version 2 backup, which has no analyses', async () => {
    await db.analyses.add(analysis(3));
    const v2 = JSON.stringify({ app: 'golf-improver', version: 2, profile: [profile], courses: [], rounds: [], plans: [], practice: [], reviews: [], scores: [], settings: [] });
    await importBackup(v2);
    expect(await db.profile.count()).toBe(1);
    expect(await db.analyses.count()).toBe(0);
  });

  it('includes past scores and the bag, and leaves out the API key', async () => {
    await db.profile.put(profile);
    await db.scores.add({ date: '2026-09-01', courseId: 1, courseName: 'Albert Park', holes: 18, score: 101 });
    await setSetting('anthropicApiKey', 'sk-ant-secret');
    const data = JSON.parse(await exportBackup());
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
