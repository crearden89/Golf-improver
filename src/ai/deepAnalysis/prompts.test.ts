import { describe, expect, it } from 'vitest';
import {
  CHECK_KEYS,
  CLUB_LOCATOR_SCHEMA,
  COACH_SCHEMA,
  clubLocatorSystemPrompt,
  clubLocatorUserPrompt,
  coachSystemPrompt,
  coachUserPrompt,
  type CoachInput,
} from './prompts';

const cam: CoachInput = {
  handedness: 'left',
  stage: 1,
  club: '7 iron',
  ballFlight: 'Ball flight not recorded',
  strike: 'not sure',
  note: '',
  score: 3,
  timings: { backswingS: 2.03, downswingS: 1.08, tempo: 1.88, pauseS: 0.1 },
  checks: [
    { key: 'setupBend', label: 'Bend over at the start', you: '36°', average: 'about 40°', pro: 'about 40°', passed: true, confidence: 'normal' },
    { key: 'tempo', label: 'Rhythm', you: '1.9 to 1', average: 'about 2 to 1', pro: '3 to 1', passed: false, confidence: 'normal' },
    { key: 'hipTurnBack', label: 'Hips turn going back', you: '18–28°', average: 'less than pros', pro: 'about 45°', passed: false, confidence: 'low' },
  ],
};

describe('club locator prompt', () => {
  it('tells Claude to read positions from the grid labels and not to guess hidden frames', () => {
    const s = clubLocatorSystemPrompt();
    expect(s).toMatch(/grid labels/);
    expect(s).toMatch(/never fill a hidden frame/);
  });
  it('asks for positions in the picture’s own pixels, the way Claude reads them best', () => {
    expect(clubLocatorSystemPrompt()).toMatch(/pixels of the image itself/);
    const { x, y } = CLUB_LOCATOR_SCHEMA.properties.frames.items.properties;
    expect(x.description).toMatch(/image’s own pixels, from its left edge/);
    expect(y.description).toMatch(/image’s own pixels, from its top edge/);
    // Nothing left over from when the labels were video pixels.
    for (const words of [clubLocatorSystemPrompt(), x.description, y.description]) expect(words).not.toMatch(/original/);
  });
  it('lists every frame time and says how big the pictures are', () => {
    const u = clubLocatorUserPrompt([{ index: 1, time: 10.2 }, { index: 2, time: 13.733 }], 'left', 'downTheLine', { width: 811, height: 1280 });
    expect(u).toContain('1: 10.200');
    expect(u).toContain('2: 13.733');
    expect(u).toContain('811 pixels wide and 1280 pixels tall');
  });
  it('requires every field', () => {
    expect(CLUB_LOCATOR_SCHEMA.properties.frames.items.required).toEqual(['index', 'status', 'x', 'y', 'confidence']);
  });
});

describe('coach writer prompt', () => {
  it('mirrors sides for a left-hander', () => {
    const s = coachSystemPrompt('left', 1);
    expect(s).toContain('lead side is the right side');
    expect(s).toContain('trail side is the left');
  });
  it('keeps the plain-words, one-fix and no-medical-advice rules', () => {
    const s = coachSystemPrompt('right', 2);
    expect(s).toMatch(/12-year-old/);
    expect(s).toMatch(/exactly one fix/);
    expect(s).toMatch(/Do not give medical advice/);
  });
  it('marks low-confidence checks in the user prompt', () => {
    const u = coachUserPrompt(cam);
    expect(u).toContain('hipTurnBack | Hips turn going back');
    expect(u).toContain('NOT YET | low confidence');
    expect(u).toContain('tempo 1.9 to 1');
  });
  it('asks for exactly 2 strong points and 3 drills, keyed to real checks', () => {
    expect(COACH_SCHEMA.properties.strongPoints.minItems).toBe(2);
    expect(COACH_SCHEMA.properties.strongPoints.maxItems).toBe(2);
    expect(COACH_SCHEMA.properties.drills.minItems).toBe(3);
    expect(COACH_SCHEMA.properties.mainFix.properties.checkKey.enum).toEqual([...CHECK_KEYS]);
  });
});
