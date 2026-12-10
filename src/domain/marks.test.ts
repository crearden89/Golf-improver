import { describe, expect, it } from 'vitest';
import { scoreMark } from './marks';

describe('scorecard marks', () => {
  it('circles under par, squares bogeys, and double-squares double bogey or worse', () => {
    expect(scoreMark(2, 4)).toBe('double-circle'); // eagle
    expect(scoreMark(1, 3)).toBe('double-circle'); // hole in one on a par 3
    expect(scoreMark(3, 4)).toBe('circle'); // birdie
    expect(scoreMark(4, 4)).toBe('none'); // par
    expect(scoreMark(5, 4)).toBe('square'); // bogey
    expect(scoreMark(6, 4)).toBe('double-square'); // double bogey
    expect(scoreMark(9, 4)).toBe('double-square');
  });

  it('leaves a hole with no score unmarked', () => {
    expect(scoreMark(null, 4)).toBe('none');
    expect(scoreMark(0, 4)).toBe('none');
  });
});
