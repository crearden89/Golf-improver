import { describe, expect, it } from 'vitest';
import type { CheckKey } from '../ai/deepAnalysis/prompts';
import type { CheckResults, CheckValues } from './deepChecks';
import type { DeepSwing } from './types';
import {
  ballAt,
  checkJudgedAt,
  checkRowsAt,
  checksInRevealOrder,
  clubAt,
  flashOpacity,
  liveAt,
  liveRows,
  momentTime,
  nearestFrame,
  pathOpacity,
  phaseAt,
  resultCard,
} from './deepPlayback';

// The golden swing's key moments (expected.json), in clip seconds and frames at 30 fps.
const times: DeepSwing['times'] = {
  takeaway: 10.5,
  top: 12.567,
  downswingStart: 12.633,
  impact: 13.75,
  finish: 15.233,
  addressWindow: [9.8, 10.267],
  audioImpactGap: 0.015,
};
const keyFrames: DeepSwing['keyFrames'] = { takeaway: 315, top: 377, downswingStart: 379, impact: 412, finish: 457, address: [294, 308] };
const START = 273;
const END = 570;
const n = END - START + 1;
// Each live value is its own window index, so a test can see which frame a number came from.
const index = Array.from({ length: n }, (_, i) => i);
const swing = {
  window: { startFrame: START, endFrame: END },
  keyFrames,
  times,
  metrics: { tempo: 1.851, backswingS: 2.067, downswingS: 1.117 },
  live: { spineDeg: index, leadKneeDeg: index, trailKneeDeg: index, headCm: index, hipTurnDeg: index },
} as unknown as DeepSwing;

describe('the phase pill (spec 11)', () => {
  it('follows the key moments', () => {
    expect(phaseAt(10.0, times)).toBe('Address');
    expect(phaseAt(10.5, times)).toBe('Backswing');
    expect(phaseAt(12.6, times)).toBe('Top');
    expect(phaseAt(12.633, times)).toBe('Downswing');
    expect(phaseAt(13.75, times)).toBe('Impact');
    expect(phaseAt(14.049, times)).toBe('Impact');
    expect(phaseAt(14.05, times)).toBe('Follow-through');
    expect(phaseAt(15.233, times)).toBe('Finish');
    expect(phaseAt(16.233, times)).toBe('Done');
  });
});

describe('the time on screen as the analysis counts it (upgrade design)', () => {
  // The app saves whole-frame moments unrounded. Impact here was timed between frames 412 (13.733 s) and 413.
  const saved = { keyFrames, times: { ...times, top: 377 / 30, finish: 457 / 30 } };
  const pill = (timeS: number) => phaseAt(momentTime(saved, timeS, 30), saved.times);

  it('names the moment on its own frame, not the part before it', () => {
    expect(pill(412 / 30)).toBe('Impact');
    // WebM keeps whole milliseconds, so frame 457 starts at 15.233 s, a hair before 457 ÷ 30.
    expect(pill(15.233)).toBe('Finish');
    expect(pill(12.566)).toBe('Top');
  });

  it('shows the impact frame’s own angles, with the rhythm already in', () => {
    // 13.75 s rounds to frame 413, but frame 412 is the one on screen.
    const live = liveAt(swing, 412 / 30, 30);
    expect(live.spineDeg).toBe(412 - START);
    expect(live.tempo).toBe(1.851);
    expect(live.downswingS).toBeCloseTo(13.75 - 12.633, 6);
    expect(liveAt(swing, 411 / 30, 30).tempo).toBeNull();
  });

  it('leaves every other frame’s time alone', () => {
    expect(momentTime(saved, 411 / 30, 30)).toBe(411 / 30);
    expect(pill(411 / 30)).toBe('Downswing');
    expect(momentTime(saved, 14.2, 30)).toBe(14.2);
  });
});

describe('the analysed frame for the video’s time (spec 11)', () => {
  it('takes the nearest frame, also from WebM’s whole-millisecond times', () => {
    expect(nearestFrame(412 / 30, 30)).toBe(412);
    expect(nearestFrame(13.733, 30)).toBe(412);
    expect(nearestFrame(0.033, 30)).toBe(1);
  });
});

describe('live numbers (spec 11)', () => {
  const at = (t: number) => liveAt(swing, t, 30);
  const i = (frame: number) => frame - START;

  it('shows nothing before the tracked frames', () => {
    expect(at(5)).toEqual({ spineDeg: null, leadKneeDeg: null, trailKneeDeg: null, headCm: null, hipTurnDeg: null, backswingS: null, downswingS: null, tempo: null });
  });
  it('shows the angles at address, and the head and hips only from takeaway', () => {
    const a = at(10.0);
    expect(a.spineDeg).toBe(i(300));
    expect(a.headCm).toBeNull();
    expect(a.hipTurnDeg).toBeNull();
    expect(a.backswingS).toBeNull();
    expect(at(10.5).headCm).toBe(i(315));
  });
  it('counts the backswing up, then holds it at the top', () => {
    expect(at(11.5).backswingS).toBeCloseTo(1.0, 6);
    expect(at(11.5).downswingS).toBeNull();
    expect(at(13.0).backswingS).toBeCloseTo(2.067, 6);
  });
  it('counts the downswing from its start and holds it at impact; the rhythm comes after impact', () => {
    expect(at(13.0).downswingS).toBeCloseTo(0.367, 6);
    expect(at(13.0).tempo).toBeNull();
    expect(at(14.5).downswingS).toBeCloseTo(1.117, 6);
    expect(at(14.5).tempo).toBe(1.851);
  });
  it('holds the head and hips at impact, and the angles at the finish', () => {
    const late = at(16.5);
    expect(late.headCm).toBe(i(412));
    expect(late.hipTurnDeg).toBe(i(412));
    expect(late.spineDeg).toBe(i(457));
    expect(late.trailKneeDeg).toBe(i(457));
    expect(at(14.0).spineDeg).toBe(i(420));
  });
});

describe('the live rows, in words', () => {
  const rows = liveRows({ spineDeg: 34.3, leadKneeDeg: 21.4, trailKneeDeg: 30.2, headCm: 4.44, hipTurnDeg: -9.0, backswingS: 1.234, downswingS: null, tempo: 1.851 }, 'left');
  const value = (label: string) => rows.find((r) => r.label === label)?.value;
  it('gives whole degrees, centimetres to 0.1 and timers to 0.01 s, with a dash while waiting', () => {
    expect(value('Bend over')).toBe('34°');
    expect(value('Head movement')).toBe('4.4 cm');
    expect(value('Swing back')).toBe('1.23 s');
    expect(value('Swing down')).toBe('—');
    expect(value('Rhythm')).toBe('1.9 to 1');
  });
  it('names the knees by lead and trail, with the side for this golfer', () => {
    expect(value('Lead knee bend (right)')).toBe('21°');
    expect(value('Trail knee bend (left)')).toBe('30°');
    const right = liveRows({ spineDeg: null, leadKneeDeg: null, trailKneeDeg: null, headCm: null, hipTurnDeg: null, backswingS: null, downswingS: null, tempo: null }, 'right');
    expect(right.map((r) => r.label)).toContain('Lead knee bend (left)');
  });
  it('says which way the hips have turned, and marks the hip number rough', () => {
    expect(value('Hip turn')).toBe('9° open');
    expect(rows.find((r) => r.label === 'Hip turn')?.rough).toBe(true);
    const back = liveRows({ spineDeg: null, leadKneeDeg: null, trailKneeDeg: null, headCm: null, hipTurnDeg: 18.4, backswingS: null, downswingS: null, tempo: null }, 'left');
    expect(back.find((r) => r.label === 'Hip turn')?.value).toBe('18° back');
  });
});

describe('when each check can be judged (spec 11)', () => {
  it('judges the set-up at takeaway, three at the top and the rest at impact', () => {
    const at: Record<CheckKey, number> = {
      setupBend: 10.5,
      backswingTime: 12.567,
      trailKneeLoads: 12.567,
      hipTurnBack: 12.567,
      headSteady: 13.75,
      downswingTime: 13.75,
      tempo: 13.75,
      postureHeld: 13.75,
      hipsOpenAtImpact: 13.75,
    };
    for (const [key, t] of Object.entries(at) as [CheckKey, number][]) expect(checkJudgedAt(key, times), key).toBe(t);
  });
  it('lists the checks in the order they get judged', () => {
    expect(checksInRevealOrder()).toEqual([
      'setupBend',
      'trailKneeLoads',
      'backswingTime',
      'hipTurnBack',
      'headSteady',
      'downswingTime',
      'tempo',
      'postureHeld',
      'hipsOpenAtImpact',
    ]);
  });
});

describe('the checks list as the swing plays (spec 11)', () => {
  const values: CheckValues = {
    setupBend: 36,
    headSteady: 4.04,
    trailKneeLoads: 12,
    backswingTime: 2.067,
    downswingTime: 1.117,
    tempo: 1.851,
    postureHeld: 9,
    hipTurnBack: 22,
    hipsOpenAtImpact: 13,
  };
  const checks: CheckResults = {
    setupBend: true,
    headSteady: true,
    trailKneeLoads: true,
    backswingTime: false,
    downswingTime: false,
    tempo: false,
    postureHeld: false,
    hipTurnBack: false,
    hipsOpenAtImpact: false,
  };
  const at = (t: number) => checkRowsAt(values, checks, times, t);

  it('waits on every check before takeaway', () => {
    const s = at(10.4);
    expect(s.rows.map((r) => r.key)).toEqual(checksInRevealOrder());
    expect(s.rows.every((r) => r.passed === null && r.detail === 'waiting…')).toBe(true);
    expect([s.judged, s.good]).toEqual([0, 0]);
  });
  it('judges the set-up at takeaway, with your number against the pros', () => {
    const s = at(10.5);
    expect(s.rows[0]).toMatchObject({ key: 'setupBend', label: 'Bend over at the start', passed: true, detail: '36° · pros about 40°' });
    expect(s.rows[1].passed).toBeNull();
    expect([s.judged, s.good]).toEqual([1, 1]);
  });
  it('has judged all nine by impact, and counts the good ones', () => {
    const s = at(13.75);
    expect(s.rows.find((r) => r.key === 'postureHeld')).toMatchObject({ passed: false, detail: 'stood up 9° · pros stay bent' });
    expect([s.judged, s.good]).toEqual([9, 3]);
  });
  it('marks the hip checks rough', () => {
    expect(
      at(13.75)
        .rows.filter((r) => r.rough)
        .map((r) => r.key),
    ).toEqual(['hipTurnBack', 'hipsOpenAtImpact']);
  });
});

describe('the result card at the finish (spec 11)', () => {
  it('shows for 1 s from the finish, easing in and out', () => {
    expect(flashOpacity(15.2, times)).toBe(0);
    expect(flashOpacity(15.233 + 0.06, times)).toBeCloseTo(0.5, 6);
    expect(flashOpacity(15.233 + 0.5, times)).toBe(1);
    expect(flashOpacity(15.233 + 0.94, times)).toBeCloseTo(0.5, 6);
    expect(flashOpacity(16.233, times)).toBe(0);
  });
  it('says the swing, the score, the rhythm against 3 to 1 and the impact time', () => {
    expect(resultCard(1, 3, 1.851, 13.75)).toEqual(['Swing 1', '3 of 9 checks', 'Rhythm 1.9 to 1 · pro 3 to 1', 'Impact at 13.75 s']);
  });
});

describe('the club path and launch line fade (spec 11)', () => {
  it('stays until about 2 s after the finish, then fades over 0.6 s', () => {
    expect(pathOpacity(17.2, times)).toBe(1);
    expect(pathOpacity(15.233 + 2.3, times)).toBeCloseTo(0.5, 6);
    expect(pathOpacity(15.233 + 2.6, times)).toBe(0);
  });
});

describe('the ball (spec 11)', () => {
  const track = Array.from({ length: n }, (_, k): [number, number] | null => (k + START <= 412 ? [371 + (k + START - 300) * 0.04, 1473] : null));
  const ballSwing = {
    ...swing,
    ball: { address: [371, 1473], track, colour: 'yellow' },
    ballFlight: [
      { frame: 413, pos: [377, 1446] },
      { frame: 414, pos: [416, 1235] },
      { frame: 415, pos: [433, 1129] },
    ],
  } as unknown as DeepSwing;
  it('rings the ball where it sits until impact', () => {
    const b = ballAt(ballSwing, 400 / 30, 30);
    expect(b.ring).toEqual(track[400 - START]);
    expect(b.burst).toBeNull();
    expect(b.launch).toEqual([]);
  });
  it('bursts at the ball for 0.4 s from impact, and draws the launch line as the ball flies', () => {
    const b = ballAt(ballSwing, 13.75 + 0.1, 30); // frame 415
    expect(b.ring).toBeNull();
    expect(b.burst?.pos).toEqual(track[412 - START]);
    expect(b.burst?.progress).toBeCloseTo(0.25, 6);
    expect(b.launch).toEqual([track[412 - START], [377, 1446], [416, 1235], [433, 1129]]);
    expect(ballAt(ballSwing, 13.75 + 0.4, 30).burst).toBeNull();
  });
  it('shows only the frames flown so far', () => {
    expect(ballAt(ballSwing, 413 / 30, 30).launch).toEqual([track[412 - START], [377, 1446]]);
  });
  it('draws no launch line when the ball was seen in the air only once (spec 7: 2 or more)', () => {
    const once = { ...ballSwing, ballFlight: [{ frame: 413, pos: [377, 1446] }] } as unknown as DeepSwing;
    expect(ballAt(once, 13.75 + 0.2, 30).launch).toEqual([]);
  });
});

describe('the club path so far (spec 11)', () => {
  const clubSwing = {
    ...swing,
    clubPath: {
      marks: [],
      segments: [
        { startFrame: 310, points: Array.from({ length: 30 }, (_, k): [number, number] => [k, k]) },
        { startFrame: 350, points: Array.from({ length: 120 }, (_, k): [number, number] => [100 + k, k]) },
      ],
    },
  } as unknown as DeepSwing;
  it('draws from takeaway to the current frame, never across a gap, with the clubhead now', () => {
    const c = clubAt(clubSwing, 360);
    expect(c.lines).toEqual([
      Array.from({ length: 25 }, (_, k) => [5 + k, 5 + k]), // frames 315–339
      Array.from({ length: 11 }, (_, k) => [100 + k, k]), // frames 350–360
    ]);
    expect(c.head).toEqual([110, 10]);
  });
  it('has no clubhead in a gap or after the finish', () => {
    expect(clubAt(clubSwing, 345).head).toBeNull();
    expect(clubAt(clubSwing, 460).head).toBeNull();
  });
  it('is empty before the club is marked', () => {
    expect(clubAt(swing, 360)).toEqual({ lines: [], head: null });
  });
});
