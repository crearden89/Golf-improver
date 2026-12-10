import { describe, expect, it } from 'vitest';
import { howIndexIsMade } from './handicapText';

describe('how the handicap is made, in words', () => {
  it('names the scores used and any cut', () => {
    expect(howIndexIsMade(1, 3, -2)).toBe('Your best score of 3, less 2.0.');
    expect(howIndexIsMade(1, 5, 0)).toBe('Your best score of 5.');
    expect(howIndexIsMade(2, 6, -1)).toBe('The average of your best 2 of 6 scores, less 1.0.');
    expect(howIndexIsMade(3, 10, 0)).toBe('The average of your best 3 of 10 scores.');
    expect(howIndexIsMade(8, 20, 0)).toBe('The average of your best 8 of your last 20 scores.');
  });
});
