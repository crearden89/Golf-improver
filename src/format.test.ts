import { describe, expect, it } from 'vitest';
import { keepUnit } from './format';

describe('a number stays on the same line as its unit', () => {
  it('joins the last number and its unit with a non-breaking space', () => {
    // Seen at 390 px: "0.25 to 0.3" then a lone "s" on the next line.
    expect(keepUnit('0.25 to 0.3 s')).toBe('0.25 to 0.3 s');
    expect(keepUnit('about 5 cm')).toBe('about 5 cm');
    expect(keepUnit('about 0.8 s and 3 cm')).toBe('about 0.8 s and 3 cm');
  });
  it('leaves words alone', () => {
    expect(keepUnit('stay bent')).toBe('stay bent');
    expect(keepUnit('most stand up')).toBe('most stand up');
    expect(keepUnit('about 2 to 1')).toBe('about 2 to 1');
  });
});
