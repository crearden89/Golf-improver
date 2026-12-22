import { describe, expect, it } from 'vitest';
// Tests may read the golden files; the app never imports from docs/ (spec 13.1).
import clubheadRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.clubhead.json?raw';
import landmarksRaw from '../../docs/deep-analysis/golden/cam-2026-12-13.landmarks.json?raw';
import type { ClubMark, ClubPath } from './types';
import type { Pt } from './deepMetrics';
import { cleanClubPath, meanErrorPx, pchip, pickLocatorFrames } from './clubPath';

interface GoldenClub {
  frameSize: [number, number];
  points: { time: number; frame: number; x: number; y: number; status: 'visible' | 'behindHead' | 'estimatedOffFrame' }[];
}
const golden = JSON.parse(clubheadRaw) as GoldenClub;
const track = JSON.parse(landmarksRaw) as { fps: number; frameHeight: number; landmarks: Record<string, (Pt | null)[]> };
const FPS = track.fps;
const H = track.frameHeight;

/** The hands as the app takes them: the midpoint of the wrists, in video pixels. */
const handsAt = (f: number): Pt | null => {
  const a = track.landmarks.left_wrist[f];
  const b = track.landmarks.right_wrist[f];
  return a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : null;
};

/** The session's marks as Claude would give them: behind the head is "hidden", above the picture "offFrame". */
function goldenMarks(): ClubMark[] {
  return golden.points.map((p): ClubMark =>
    p.status === 'visible'
      ? { frame: p.frame, time: p.time, status: 'visible', pos: [p.x, p.y], confidence: 'high' }
      : { frame: p.frame, time: p.time, status: p.status === 'behindHead' ? 'hidden' : 'offFrame', pos: null, confidence: 'high' },
  );
}
const visible = golden.points.filter((p) => p.status === 'visible');

/** The path's point at a clip frame, or null where no segment covers it. */
function at(path: ClubPath, frame: number): Pt | null {
  for (const s of path.segments) {
    const k = frame - s.startFrame;
    if (k >= 0 && k < s.points.length) return s.points[k];
  }
  return null;
}
const spans = (path: ClubPath) => path.segments.map((s) => [s.startFrame, s.startFrame + s.points.length - 1]);
const withMark = (frame: number, pos: Pt): ClubMark[] => goldenMarks().map((m) => (m.frame === frame ? { ...m, pos } : m));

/** The golden key moments (expected.json), as clip frame / fps like the app's DeepSwing.times. */
const camTimes = { takeaway: 315 / 30, top: 377 / 30, downswingStart: 379 / 30, impact: 13.75, finish: 457 / 30 };

describe('picking the frames for Claude (spec 8.1)', () => {
  it('follows the spec’s pace when the swing fits', () => {
    const times = { takeaway: 30 / 30, top: 57 / 30, downswingStart: 59 / 30, impact: 68 / 30, finish: 96 / 30 };
    expect(pickLocatorFrames(times, 30, { startFrame: 0, endFrame: 200 })).toEqual([
      // every 0.2 s from takeaway − 0.3 s to the top
      21, 27, 33, 39, 45, 51, 57,
      // every 0.1 s from the top through the slow start of the downswing
      60, 63,
      // every frame from 60% of the downswing to impact + 0.2 s
      65, 66, 67, 68, 69, 70, 71, 72, 73, 74,
      // every 0.2 s to the finish + 0.3 s
      80, 86, 92, 98, 104,
    ]);
  });

  it('gives the golden slow swing the spec’s full pace', () => {
    const frames = pickLocatorFrames(camTimes, FPS, { startFrame: 0, endFrame: 861 });
    expect(frames).toEqual([
      // every 0.2 s from takeaway − 0.3 s to the top
      306, 312, 318, 324, 330, 336, 342, 348, 354, 360, 366, 372,
      // every 0.1 s from the top through the slow start of the downswing
      377, 380, 383, 386, 389, 392, 395, 398,
      // every frame from 60% of the downswing to impact + 0.2 s
      400, 401, 402, 403, 404, 405, 406, 407, 408, 409, 410, 411, 412, 413, 414, 415, 416, 417, 418,
      // every 0.2 s to the finish + 0.3 s
      424, 430, 436, 442, 448, 454, 460, 466,
    ]);
  });

  it('gives Claude enough stills for the line to follow the club, not cut its corners', () => {
    // The session's own path read off at just the frames Claude gets, then drawn again by the app.
    const own = cleanClubPath(goldenMarks(), handsAt, FPS, H);
    const marks = pickLocatorFrames(camTimes, FPS, { startFrame: 0, endFrame: 861 }).map((frame): ClubMark => {
      const pos = at(own, frame);
      return { frame, time: frame / FPS, status: pos ? 'visible' : 'hidden', pos, confidence: 'high' };
    });
    const { meanPx, compared } = meanErrorPx(cleanClubPath(marks, handsAt, FPS, H), visible.map((p) => ({ frame: p.frame, pos: [p.x, p.y] as Pt })));
    expect(compared).toBeGreaterThanOrEqual(25);
    expect(meanPx).toBeLessThan(2);
  });

  it('thins the slow parts first when a swing is too long, and never leaves a stretch the path couldn’t cross', () => {
    // The spec's pace gives 52 frames. Going back and through slow down to every 0.3 s; the top and
    // the fast part keep theirs.
    const slow = { takeaway: 1.0, top: 3.4, downswingStart: 3.5, impact: 4.6, finish: 6.6 };
    const frames = pickLocatorFrames(slow, 30, { startFrame: 0, endFrame: 300 });
    expect(frames).toEqual([
      21, 30, 39, 48, 57, 66, 75, 84, 93, 102,
      105, 108, 111, 114, 117, 120, 123,
      125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144,
      153, 162, 171, 180, 189, 198, 207,
    ]);
    const gapsS = frames.slice(1).map((f, k) => (f - frames[k]) / 30);
    expect(Math.max(...gapsS)).toBeLessThanOrEqual(0.35);
  });

  it('never sends more than 48 frames, and stays inside the swing window', () => {
    for (const fps of [60, 120, 240]) {
      const slow = { takeaway: 1.0, top: 2.4, downswingStart: 2.5, impact: 3.6, finish: 5.0 };
      const frames = pickLocatorFrames(slow, fps, { startFrame: 0, endFrame: 10 * fps });
      expect(frames.length).toBeLessThanOrEqual(48);
      expect(frames).toEqual([...new Set(frames)].sort((a, b) => a - b));
      const gapsS = frames.slice(1).map((f, k) => (f - frames[k]) / fps);
      expect(Math.max(...gapsS)).toBeLessThanOrEqual(0.35);
    }

    const inside = pickLocatorFrames(camTimes, FPS, { startFrame: 310, endFrame: 440 });
    expect(inside[0]).toBeGreaterThanOrEqual(310);
    expect(inside[inside.length - 1]).toBeLessThanOrEqual(440);
  });
});

describe('the smooth curve (spec 8.4: PCHIP)', () => {
  it('is a straight line through points on a straight line', () => {
    const got = pchip([0, 2, 5, 9], [1, 5, 11, 19], [1, 3, 4, 7]);
    for (const [k, want] of [3, 7, 9, 15].entries()) expect(got[k]).toBeCloseTo(want, 9);
  });

  it('passes through every point and never overshoots between two of them', () => {
    const xs = [0, 1, 2, 3, 4];
    const ys = [0, 0, 1, 1, 0];
    const fine = Array.from({ length: 41 }, (_, k) => k / 10);
    const got = pchip(xs, ys, fine);
    for (const [k, x] of fine.entries()) {
      const i = Math.min(Math.floor(x), 3);
      expect(got[k]).toBeGreaterThanOrEqual(Math.min(ys[i], ys[i + 1]) - 1e-12);
      expect(got[k]).toBeLessThanOrEqual(Math.max(ys[i], ys[i + 1]) + 1e-12);
    }
    expect(pchip(xs, ys, xs)).toEqual(ys);
  });

  it('joins two points with a straight line', () => {
    expect(pchip([10, 20], [100, 0], [10, 15, 20])).toEqual([100, 50, 0]);
  });
});

describe('cleaning Claude’s marks into a path (spec 8.4)', () => {
  const path = cleanClubPath(goldenMarks(), handsAt, FPS, H);

  it('draws one point per frame through every mark, and no curve across a gap longer than 0.35 s', () => {
    // Behind the head 12.2–12.9 s (a 1.0 s gap) and above the picture at 14.5 and 14.7 s (0.6 s)
    // split the path; the 0.27 s without a mark at 14.0–14.1 s does not.
    expect(spans(path)).toEqual([
      [306, 360],
      [390, 429],
      [447, 456],
    ]);
    for (const p of visible) expect(at(path, p.frame)).toEqual([p.x, p.y]);
  });

  it('never overshoots between two marks', () => {
    let pairs = 0;
    for (const [k, p] of visible.slice(0, -1).entries()) {
      const q = visible[k + 1];
      if (q.frame - p.frame > 0.35 * FPS) continue; // across a gap: not joined
      pairs++;
      for (let f = p.frame; f <= q.frame; f++) {
        const [x, y] = at(path, f) as Pt;
        expect(x).toBeGreaterThanOrEqual(Math.min(p.x, q.x));
        expect(x).toBeLessThanOrEqual(Math.max(p.x, q.x));
        expect(y).toBeGreaterThanOrEqual(Math.min(p.y, q.y));
        expect(y).toBeLessThanOrEqual(Math.max(p.y, q.y));
      }
    }
    expect(pairs).toBe(28); // 30 pairs of visible marks, less the two across the gaps
  });

  it('keeps the real marks where the club whips round much faster than the hands', () => {
    // 13.53–13.6 s: the club moves 494 px while the hands move 10 px. The spec's 3 × hands + 40 px
    // test alone would drop these (and 10.6–11.2 s); the club's own path shows they're real.
    for (const f of [318, 324, 330, 336, 406, 408, 409]) {
      const p = visible.find((v) => v.frame === f);
      expect(at(path, f)).toEqual([p?.x, p?.y]);
    }
  });

  it('drops a mark that jumps away from both neighbours', () => {
    // Near impact, where Claude saw every frame, the path joins up again across the dropped mark.
    const fast = cleanClubPath(withMark(409, [900, 300]), handsAt, FPS, H);
    const [x, y] = at(fast, 409) as Pt;
    expect(x).toBeGreaterThan(370);
    expect(x).toBeLessThan(564);
    expect(y).toBeGreaterThan(1279);
    expect(y).toBeLessThan(1561);

    // Going back, where Claude saw every 0.2 s, a dropped mark leaves 0.4 s with nothing seen, so
    // the path stops and starts again.
    const slow = cleanClubPath(withMark(330, [100, 1800]), handsAt, FPS, H);
    expect(at(slow, 330)).toBeNull();
    expect(spans(slow)).toEqual([
      [306, 324],
      [336, 360],
      [390, 429],
      [447, 456],
    ]);
    expect(at(cleanClubPath(withMark(312, [900, 300]), handsAt, FPS, H), 312)).toBeNull();
  });

  it('drops only the bad mark, not the good one next to it', () => {
    // Claude marking the hands instead of the head at 11.6 s.
    const cleaned = cleanClubPath(withMark(348, handsAt(348) as Pt), handsAt, FPS, H);
    expect(at(cleaned, 348)).toBeNull();
    expect(at(cleaned, 342)).toEqual([970, 215]);
    expect(at(cleaned, 354)).toEqual([727, 303]);
  });

  it('joins across a gap of 0.35 s but not a longer one', () => {
    const mark = (frame: number, status: ClubMark['status'] = 'visible'): ClubMark => ({
      frame,
      time: frame / 20,
      status,
      pos: status === 'visible' ? [100 + frame, 200] : null,
      confidence: 'high',
    });
    // At 20 fps, 0.35 s is 7 frames.
    const joined = cleanClubPath([mark(0), mark(7), mark(14)], () => null, 20, 1920);
    expect(spans(joined)).toEqual([[0, 14]]);
    const split = cleanClubPath([mark(0), mark(7), mark(8, 'hidden'), mark(15)], () => null, 20, 1920);
    expect(spans(split)).toEqual([
      [0, 7],
      [15, 15],
    ]);
  });

  it('keeps every mark Claude gave, and rounds the path to 0.1 px with no −0', () => {
    const marks: ClubMark[] = [
      { frame: 0, time: 0, status: 'blurred', pos: [-0.04, 10.04], confidence: 'low' },
      { frame: 2, time: 2 / 30, status: 'visible', pos: [-0.02, 10.3], confidence: 'medium' },
    ];
    const p = cleanClubPath(marks, () => null, 30, 1920);
    expect(p.marks).toEqual(marks);
    expect(p.segments[0].points).toEqual([
      [0, 10],
      [0, 10.2],
      [0, 10.3],
    ]);
    for (const [x, y] of p.segments[0].points) expect(Object.is(x, -0) || Object.is(y, -0)).toBe(false);
  });
});

describe('how close the path is to the session’s marks (spec 8.5)', () => {
  it('is 0 for the session’s own marks on all 31 visible frames', () => {
    const path = cleanClubPath(goldenMarks(), handsAt, FPS, H);
    expect(meanErrorPx(path, visible.map((p) => ({ frame: p.frame, pos: [p.x, p.y] as Pt })))).toEqual({ meanPx: 0, compared: 31, uncovered: 0 });
  });

  it('averages the distance on the frames the path covers and counts the rest', () => {
    const path: ClubPath = {
      marks: [],
      segments: [
        {
          startFrame: 10,
          points: [
            [0, 0],
            [10, 0],
            [20, 0],
          ],
        },
      ],
    };
    const reference = [
      { frame: 10, pos: [0, 3] as Pt },
      { frame: 11, pos: [10, 4] as Pt },
      { frame: 30, pos: [0, 0] as Pt },
    ];
    expect(meanErrorPx(path, reference)).toEqual({ meanPx: 3.5, compared: 2, uncovered: 1 });
    expect(meanErrorPx(path, [{ frame: 30, pos: [0, 0] }])).toEqual({ meanPx: null, compared: 0, uncovered: 1 });
  });
});
