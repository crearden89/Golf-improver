import { describe, expect, it } from 'vitest';
import { parseHeightCm, whyNoDeepAnalysis } from './deepEligibility';

const ok = { kind: 'video', angle: 'downTheLine', slowMotion: false, heightCm: 175 } as const;

describe('when Deep analysis can run (spec "User flow" 1, 5.5 and "Errors")', () => {
  it('runs on a real-time, down-the-line video when the height is known', () => {
    expect(whyNoDeepAnalysis(ok)).toBeNull();
  });
  it('gives the spec’s reason for each clip it can’t run on', () => {
    expect(whyNoDeepAnalysis({ ...ok, angle: 'faceOn' })).toBe('Deep analysis needs a down-the-line clip (camera behind you).');
    expect(whyNoDeepAnalysis({ ...ok, slowMotion: true })).toBe('Deep analysis needs normal speed.');
    expect(whyNoDeepAnalysis({ ...ok, kind: 'photo' })).toBe('Deep analysis needs a video, not a photo.');
  });
  it('asks for the height last, because the card asks for it right there', () => {
    expect(whyNoDeepAnalysis({ ...ok, heightCm: undefined })).toBe('Add your height first.');
    expect(whyNoDeepAnalysis({ ...ok, angle: 'faceOn', heightCm: undefined })).toBe('Deep analysis needs a down-the-line clip (camera behind you).');
  });
});

describe('your height for the scale (spec "User flow" 1 and 5.2)', () => {
  it('takes whole centimetres from 120 to 220', () => {
    expect(parseHeightCm('175')).toBe(175);
    expect(parseHeightCm(' 120 ')).toBe(120);
    expect(parseHeightCm('220')).toBe(220);
  });
  it('turns down anything else', () => {
    for (const bad of ['', '119', '221', '175.5', '1.75', '6ft', '-175']) expect(parseHeightCm(bad), bad).toBeNull();
  });
});
