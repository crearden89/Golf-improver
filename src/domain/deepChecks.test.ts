import { describe, expect, it } from 'vitest';
import { CHECK_KEYS, COACH_SCHEMA } from '../ai/deepAnalysis/prompts';
import type { DeepSwing } from './types';
import { KEY_MOMENTS } from './keyMoments';
import { COACH_WORD_LIMITS, coachingBlocker, countPassed, formatValue, judgeChecks, rankSwings, roughNotes, ruleText, timingCaption, validateCoaching, whatsDifferent, type CheckValues } from './deepChecks';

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

describe('checking Claude’s coaching before it is shown (spec 10 and 13.3)', () => {
  // Fails the backswing, downswing, tempo and hip turn checks; passes the other five.
  const checks = judgeChecks({ ...allPass, backswingTime: 2, downswingTime: 1.1, tempo: 1.9, hipTurnBack: 20 });
  const drill = (name: string, libraryDrillId: string) => ({ name, how: 'Swish the club past the ball spot.', reps: '3 sets of 10 swings, no ball', libraryDrillId });
  const good = {
    strongPoints: [
      { checkKey: 'headSteady', title: 'Still head', text: 'Your head moved 3.0 cm, as steady as a pro.' },
      { checkKey: 'postureHeld', title: 'Kept your bend', text: 'You stood up only 2°.' },
    ],
    mainFix: { checkKey: 'downswingTime', title: 'Swing down faster', text: 'Your downswing took 1.10 s. Pros take about 0.3 s.' },
    drills: [drill('Whoosh', 'none'), drill('Mirror top', 'swing-mirror-top'), drill('Count it', 'none')],
    howToCheck: 'Film again and beat 0.8 s for the downswing.',
    styleMatch: { player: 'none', why: '' },
  };
  const problems = (result: unknown) => {
    const v = validateCoaching(result, checks);
    return v.ok ? [] : v.problems;
  };

  it('accepts coaching that holds together with the numbers', () => {
    expect(validateCoaching(good, checks)).toEqual({ ok: true, coaching: good });
  });

  it('rejects a strong point on a check that did not pass', () => {
    const bad = { ...good, strongPoints: [good.strongPoints[0], { checkKey: 'tempo', title: 'Rhythm', text: 'Nice rhythm.' }] };
    expect(problems(bad)).toEqual(['strong point 2 (tempo) is on a check that did not pass']);
  });

  it('rejects a fix on a low-confidence check, even one that failed', () => {
    expect(problems({ ...good, mainFix: { ...good.mainFix, checkKey: 'hipTurnBack' } })).toEqual(['the main fix (hipTurnBack) is a low-confidence check']);
  });

  it('rejects a fix on a check that passed', () => {
    expect(problems({ ...good, mainFix: { ...good.mainFix, checkKey: 'headSteady' } })).toEqual(['the main fix (headSteady) is on a check that passed']);
  });

  it('wants exactly 2 strong points, on different checks, and exactly 3 drills', () => {
    expect(problems({ ...good, strongPoints: [good.strongPoints[0]] })).toEqual(['there must be exactly 2 strong points, not 1']);
    expect(problems({ ...good, strongPoints: [good.strongPoints[0], good.strongPoints[0]] })).toEqual(['both strong points are on the same check (headSteady)']);
    expect(problems({ ...good, drills: [...good.drills, drill('Extra', 'none')] })).toEqual(['there must be exactly 3 drills, not 4']);
    expect(problems({ ...good, drills: good.drills.slice(0, 2) })).toEqual(['there must be exactly 3 drills, not 2']);
  });

  it('wants library drill ids that exist, or "none"', () => {
    expect(problems({ ...good, drills: [good.drills[0], drill('Made up', 'secret-drill'), good.drills[2]] })).toEqual(['drill 2 has an unknown library id (secret-drill)']);
  });

  it('never lets through missing, empty or unknown text', () => {
    expect(problems(null)).toEqual(['the reply is not an object']);
    expect(problems({ ...good, howToCheck: ' ' })).toEqual(['howToCheck is missing or empty']);
    expect(problems({ ...good, mainFix: { ...good.mainFix, text: 7 } })).toEqual(['mainFix.text is missing or empty']);
    expect(problems({ ...good, strongPoints: [good.strongPoints[0], { ...good.strongPoints[1], checkKey: 'grip' }] })).toEqual(['strong point 2 has an unknown check (grip)']);
    expect(problems({ ...good, styleMatch: { player: 'none' } })).toEqual(['styleMatch.why is missing']);
  });

  // spec 12: the report is one A4 page, so runaway text is sent back. A fifth over the limit is let through,
  // so a reply a word or two long doesn't cost a second paid call.
  it('sends back text more than a fifth over the prompt’s word limit, giving Claude the limit', () => {
    const words = (n: number) => Array.from({ length: n }, () => 'swing').join(' ');
    expect(problems({ ...good, mainFix: { ...good.mainFix, text: words(60) } })).toEqual([]);
    expect(problems({ ...good, mainFix: { ...good.mainFix, text: words(61) } })).toEqual(['mainFix.text is 61 words long (50 at most)']);
    expect(problems({ ...good, mainFix: { ...good.mainFix, title: words(7) } })).toEqual(['mainFix.title is 7 words long (5 at most)']);
    expect(problems({ ...good, howToCheck: words(37) })).toEqual(['howToCheck is 37 words long (30 at most)']);
    expect(problems({ ...good, strongPoints: [good.strongPoints[0], { ...good.strongPoints[1], text: words(31) }] })).toEqual(['strongPoints[1].text is 31 words long (25 at most)']);
    expect(problems({ ...good, drills: [good.drills[0], good.drills[1], { ...good.drills[2], how: words(31), reps: words(11) }] })).toEqual([
      'drills[2].how is 31 words long (25 at most)',
      'drills[2].reps is 11 words long (8 at most)',
    ]);
  });

  it('holds Claude to the same word limits its prompt gives it', () => {
    const p = COACH_SCHEMA.properties;
    const stated: [string, number][] = [
      [p.strongPoints.items.properties.title.description, COACH_WORD_LIMITS.strongPoint.title],
      [p.strongPoints.items.properties.text.description, COACH_WORD_LIMITS.strongPoint.text],
      [p.mainFix.properties.title.description, COACH_WORD_LIMITS.mainFix.title],
      [p.mainFix.properties.text.description, COACH_WORD_LIMITS.mainFix.text],
      [p.drills.items.properties.how.description, COACH_WORD_LIMITS.drill.how],
      [p.howToCheck.description, COACH_WORD_LIMITS.howToCheck],
    ];
    const spelt = ['zero', 'one', 'two', 'three', 'four', 'five'];
    for (const [description, limit] of stated) expect(description).toMatch(new RegExp(`\\b(${limit}|${spelt[limit] ?? limit}) words`, 'i'));
  });

  describe('what Claude saw in the pictures (upgrade design)', () => {
    const note = (over: object = {}) => ({ moment: 'top', kind: 'good', title: 'Flat lead wrist', text: 'Your lead wrist is flat at the top, so the club points where it should.', ...over });
    const all = [...KEY_MOMENTS];
    const seen = (notes: unknown, sent = all) => {
      const v = validateCoaching({ ...good, seen: notes }, checks, sent);
      return v.ok ? v.coaching.seen : v.problems;
    };

    it('keeps notes that name a picture Claude was sent, and only the fields the page shows', () => {
      expect(seen([{ ...note(), extra: 'x' }, note({ moment: 'finish', kind: 'later' })])).toEqual([note(), note({ moment: 'finish', kind: 'later' })]);
      // Structured outputs may change an enum value's capitals.
      expect(seen([note({ moment: 'Top', kind: 'GOOD' })])).toEqual([note()]);
    });

    it('drops a note it can’t stand behind, without sending the coaching back', () => {
      const bad: [string, object][] = [
        ['a moment that wasn’t sent', { moment: 'halfwayBack' }],
        ['no such moment', { moment: 'waggle' }],
        ['no such kind', { kind: 'urgent' }],
        ['no title', { title: ' ' }],
        ['no text', { text: 7 }],
        ['a number: only the app measures', { text: 'Your lead arm is 20° too low.' }],
        ['an angle in words', { text: 'Your lead arm is ten degrees too low.' }],
        ['a distance in words', { text: 'Your head drifts about five centimetres back.' }],
        ['a share in words', { text: 'About eighty per cent of your weight is forward.' }],
        ['a side a left-hander could read the wrong way', { text: 'Your left arm is straight.' }],
        ['a side in the title', { title: 'Right elbow tucked' }],
        ['far too long', { text: Array.from({ length: 37 }, () => 'swing').join(' ') }],
        ['a title far too long', { title: 'one more very long title for this' }],
      ];
      const sent = all.filter((m) => m !== 'halfwayBack');
      for (const [why, over] of bad) expect(seen([note(over), note()], sent), why).toEqual([note()]);
      expect(seen(['not a note', null, note()])).toEqual([note()]);
    });

    it('keeps three at most, and only one thing for later, so the one fix stays the one fix', () => {
      const later = (title: string) => note({ kind: 'later', title });
      expect(seen([later('A'), later('B'), note(), note({ title: 'Still head' }), note({ title: 'Balanced' })])).toEqual([later('A'), note(), note({ title: 'Still head' })]);
    });

    it('says "looked and had nothing to add" and "had no pictures" differently', () => {
      expect(seen([])).toEqual([]);
      expect(seen(undefined)).toEqual([]);
      // With no pictures sent, whatever Claude says it saw is left out.
      const v = validateCoaching({ ...good, seen: [note()] }, checks, []);
      expect(v).toEqual({ ok: true, coaching: good });
      expect(validateCoaching({ ...good, seen: [note()] }, checks)).toEqual({ ok: true, coaching: good });
    });

    it('holds the notes to the limits its prompt gives', () => {
      const p = COACH_SCHEMA.properties.seen.items.properties;
      expect(p.title.description).toMatch(/\bfive words/i);
      expect(COACH_WORD_LIMITS.seen.title).toBe(5);
      expect(p.text.description).toMatch(new RegExp(`\\b${COACH_WORD_LIMITS.seen.text} words`));
    });
  });

  it('says when no coaching can meet the rules, so Claude isn’t asked', () => {
    expect(coachingBlocker(checks)).toBeNull();
    expect(coachingBlocker(judgeChecks(allPass))).toBe('All nine checks passed, so there’s no one thing to fix. Film again soon to check it holds.');
    expect(coachingBlocker(judgeChecks({ ...allPass, setupBend: 10, headSteady: 9, trailKneeLoads: 0, backswingTime: 2, downswingTime: 1.1, tempo: 1.9, postureHeld: 9, hipTurnBack: 20 }))).toBe(
      'Claude’s coaching starts from two checks you passed, and this swing passed fewer. Use the table above for now.',
    );
    expect(coachingBlocker(judgeChecks({ ...allPass, hipTurnBack: 20, hipsOpenAtImpact: 10 }))).toBe(
      'Only the hip checks are left to work on, and they’re too rough from a phone video to build a fix on.',
    );
  });
});
