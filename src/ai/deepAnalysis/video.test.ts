import { describe, expect, it } from 'vitest';
import { medianStep, rmsPeakTime } from './video';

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

describe('the strike sound (spec 5.5)', () => {
  // 20 s at 1000 samples a second: quiet hiss, a neighbour's loud strike at 12.0 s, ours at 13.76 s.
  const rate = 1000;
  const clip = (bursts: [number, number][]) => {
    const a = new Float32Array(20 * rate).map((_, i) => 0.01 * Math.sin(i));
    for (const [at, amp] of bursts) for (let i = Math.round(at * rate); i < Math.round((at + 0.01) * rate); i++) a[i] = amp * (i % 2 ? 1 : -1);
    return a;
  };
  it('finds the loudest 10 ms within the search window and gives its middle', () => {
    expect(rmsPeakTime(clip([[12.0, 1.0], [13.76, 0.8]]), rate, 13.45, 14.05)).toBeCloseTo(13.765, 9);
  });
  it('gives nothing for a silent clip', () => {
    expect(rmsPeakTime(new Float32Array(20 * rate), rate, 13.45, 14.05)).toBeNull();
  });
  it('gives nothing when no sound stands out from the hiss (a practice swing)', () => {
    expect(rmsPeakTime(clip([[12.0, 1.0]]), rate, 13.45, 14.05)).toBeNull();
  });
});
