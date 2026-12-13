import { describe, expect, it } from 'vitest';
import { medianStep } from './video';

describe('frame rate from presented frames (spec 1)', () => {
  it('takes the middle step, so one dropped frame does not move it', () => {
    const t = [0, 1 / 30, 2 / 30, 4 / 30, 5 / 30, 6 / 30]; // frame 3 was dropped
    expect(1 / medianStep(t)!).toBeCloseTo(30, 6);
  });
  it('ignores repeated times and gives nothing for fewer than two frames', () => {
    expect(medianStep([0.5, 0.5, 0.5])).toBeNull();
    expect(medianStep([0.5])).toBeNull();
  });
});
