import { describe, expect, it } from 'vitest';
import { CHECK_KEYS } from '../ai/deepAnalysis/prompts';
import type { DeepSwing } from './types';
import { countPassed, formatValue, judgeChecks, rankSwings, roughNotes, ruleText, timingCaption, whatsDifferent, type CheckValues } from './deepChecks';

/** A swing that passes all nine checks; each test moves one value. */
const allPass: CheckValues = {
  setupBend: 38,
  headSteady: 3,
  trailKneeLoads: 8,
  backswingTime: 0.85,
  downswingTime: 0.3,
  tempo: 3,
  postureHeld: 2,
  hipTurnBack: 45,
  hipsOpenAtImpact: 36,
};
const passes = (key: keyof CheckValues, value: number) => judgeChecks({ ...allPass, [key]: value })[key];

describe('check boundaries (spec 7)', () => {
  it('passes the tempo at exactly 2.5 and 3.5, and fails just outside', () => {
    expect(passes('tempo', 2.5)).toBe(true);
    expect(passes('tempo', 3.5)).toBe(true);
    expect(passes('tempo', 2.49)).toBe(false);
    expect(passes('tempo', 3.51)).toBe(false);
  });
  it('passes set-up bend from 30° to 45° only', () => {
    expect(passes('setupBend', 30)).toBe(true);
    expect(passes('setupBend', 45)).toBe(true);
    expect(passes('setupBend', 29.9)).toBe(false);
    expect(passes('setupBend', 45.1)).toBe(false);
  });
  it('uses "or less" limits for head, times and posture', () => {
    expect(passes('headSteady', 5)).toBe(true);
    expect(passes('headSteady', 5.01)).toBe(false);
    expect(passes('backswingTime', 1.2)).toBe(true);
    expect(passes('backswingTime', 1.21)).toBe(false);
    expect(passes('downswingTime', 0.5)).toBe(true);
    expect(passes('downswingTime', 0.51)).toBe(false);
    expect(passes('postureHeld', 5)).toBe(true);
    expect(passes('postureHeld', 5.1)).toBe(false);
  });
  it('uses "or more" limits for the back knee and both hip checks', () => {
    expect(passes('trailKneeLoads', 5)).toBe(true);
    expect(passes('trailKneeLoads', 4.99)).toBe(false);
    expect(passes('hipTurnBack', 35)).toBe(true);
    expect(passes('hipTurnBack', 34.9)).toBe(false);
    expect(passes('hipsOpenAtImpact', 25)).toBe(true);
    expect(passes('hipsOpenAtImpact', 24.9)).toBe(false);
  });
  it('counts the score out of nine', () => {
    expect(countPassed(judgeChecks(allPass))).toBe(9);
    expect(countPassed(judgeChecks({ ...allPass, tempo: 1.9, downswingTime: 1.1 }))).toBe(7);
  });
});

describe('words for the table', () => {
  it('writes each rule without symbols', () => {
    expect(ruleText('tempo')).toBe('2.5 to 3.5 to 1');
    expect(ruleText('setupBend')).toBe('30° to 45°');
    expect(ruleText('backswingTime')).toBe('1.2 s or less');
    expect(ruleText('headSteady')).toBe('5 cm or less');
    expect(ruleText('hipTurnBack')).toBe('35° or more');
    for (const k of CHECK_KEYS) expect(ruleText(k)).not.toMatch(/[≤≥<>]/);
  });
  it('formats the golfer’s number with its unit', () => {
    expect(formatValue('setupBend', 34.282)).toBe('34°');
    expect(formatValue('headSteady', 4.437)).toBe('4.4 cm');
    expect(formatValue('backswingTime', 2.067)).toBe('2.07 s');
    expect(formatValue('tempo', 1.851)).toBe('1.9 to 1');
    expect(formatValue('trailKneeLoads', 10.644)).toBe('11° straighter');
    expect(formatValue('postureHeld', 8.367)).toBe('stood up 8°');
    expect(formatValue('postureHeld', -2.2)).toBe('bent 2° more');
  });
});

describe('best and worst swing (spec 6.9)', () => {
  const swing = (values: CheckValues) => ({ values, checks: judgeChecks(values) });

  it('shows no best or worst for a single swing', () => {
    expect(rankSwings([swing(allPass)])).toBeNull();
  });
  it('ranks by checks passed, breaking ties with the tempo closest to 3.0', () => {
    const a = swing({ ...allPass, tempo: 2.6, downswingTime: 0.9 }); // 8 checks
    const b = swing({ ...allPass, tempo: 3.1, downswingTime: 0.9 }); // 8 checks, tempo nearer 3
    const c = swing({ ...allPass, tempo: 1.8, downswingTime: 0.9 }); // 7 checks
    expect(rankSwings([a, b, c])).toEqual({ best: 1, worst: 2 });
    expect(rankSwings([a, b])).toEqual({ best: 1, worst: 0 });
  });
  it('names the check that differs most, in words', () => {
    const best = { ...allPass, downswingTime: 0.6, tempo: 2.4 };
    const worst = { ...allPass, downswingTime: 1.1, tempo: 2.4 };
    expect(whatsDifferent(best, worst)).toBe('What’s different: your best swing came down in 0.6 s, your worst in 1.1 s.');
  });
});

describe('the timing chart in words (spec 12)', () => {
  it('compares the rhythm with the pros in whole numbers a 12-year-old can read', () => {
    expect(timingCaption(1.851)).toBe('Pros swing down 3 times faster than they swing back. You swing down about 2 times faster.');
    expect(timingCaption(3.04)).toBe('Pros swing down 3 times faster than they swing back. You swing down about 3 times faster, like a pro.');
    expect(timingCaption(2.6)).toBe('Pros swing down 3 times faster than they swing back. You swing down about 3 times faster, like a pro.');
  });
  it('says so plainly when the downswing is no faster than the backswing', () => {
    expect(timingCaption(1.2)).toBe('Pros swing down 3 times faster than they swing back. You swing down at about the same speed as you swing back.');
    expect(timingCaption(0.8)).toBe('Pros swing down 3 times faster than they swing back. You swing down more slowly than you swing back.');
  });
});

describe('what was rough this time, in plain words (spec 4, 5.1 and 5.5)', () => {
  const swing = (over: Partial<Pick<DeepSwing, 'impactSource' | 'confidence'>>) =>
    ({ impactSource: 'ball', confidence: { level: 'normal', scale: 'normal', impact: 'normal' }, ...over }) as DeepSwing;
  it('says nothing when every measure was sure', () => {
    expect(roughNotes(swing({}))).toEqual([]);
  });
  it('explains where impact came from when the ball didn’t time it', () => {
    expect(roughNotes(swing({ impactSource: 'audio', confidence: { level: 'normal', scale: 'normal', impact: 'low' } }))).toEqual([
      'Impact is timed from the strike sound, because the ball wasn’t followed off the mat.',
    ]);
    expect(roughNotes(swing({ impactSource: 'pose', confidence: { level: 'normal', scale: 'normal', impact: 'low' } }))).toEqual([
      'Impact is timed from your body, because there was no ball or strike sound to go by.',
    ]);
    expect(roughNotes(swing({ confidence: { level: 'normal', scale: 'normal', impact: 'low' } }))).toEqual([
      'The strike sound and the ball disagreed, so impact may be a frame or two out.',
    ]);
  });
  it('flags a rough size or tilt', () => {
    expect(roughNotes(swing({ confidence: { level: 'low', scale: 'low', impact: 'normal' } }))).toEqual([
      'Two ways of measuring your size on the video disagreed, so the centimetres are rough.',
      'We couldn’t find the grass line to level the picture, so the angles are rough.',
    ]);
  });
});
