import { describe, expect, it } from 'vitest';
import { orderFromSi, parseRatings, siFromOrder } from './courseForm';

const SI = [7, 13, 17, 1, 11, 3, 15, 9, 5, 8, 14, 18, 2, 12, 4, 16, 10, 6];

describe('stroke index from the order the holes were tapped', () => {
  it('turns 18 taps, hardest first, into each hole’s index and back', () => {
    const order = orderFromSi(SI);
    expect(order.slice(0, 3)).toEqual([4, 13, 6]); // index 1, 2, 3
    expect(siFromOrder(order)).toEqual(SI);
  });

  it('has no stroke index until all 18 holes are tapped', () => {
    expect(siFromOrder([4, 13, 6])).toBeUndefined();
    expect(orderFromSi(undefined)).toEqual([]);
    expect(orderFromSi([1, 2, 3])).toEqual([]);
  });
});

describe('reading the ratings typed in', () => {
  it('accepts a decimal point or comma for the Scratch Rating, and a whole Slope', () => {
    expect(parseRatings('70,4', '126')).toEqual({ scratch: 70.4, slope: 126, errors: {} });
    expect(parseRatings(' 69.0 ', '113')).toEqual({ scratch: 69, slope: 113, errors: {} });
  });

  it('leaves blank ratings out without complaint', () => {
    expect(parseRatings('', '')).toEqual({ errors: {} });
  });

  it('explains numbers that can’t be right', () => {
    expect(parseRatings('704', '126').errors.scratch).toBe('Scratch Rating is a number like 70.5.');
    expect(parseRatings('70.45', '126').errors.scratch).toBe('Scratch Rating is a number like 70.5.');
    expect(parseRatings('70.4', '50').errors.slope).toBe('Slope Rating is a whole number from 55 to 155.');
    expect(parseRatings('70.4', '12.5').errors.slope).toBe('Slope Rating is a whole number from 55 to 155.');
  });
});
