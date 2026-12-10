import { describe, expect, it } from 'vitest';
import { DEFAULT_BAG, MAX_CLUBS, bagRows, clubFor, parseCarry, readBagRows } from './bag';
import type { BagClub } from './types';

const bag = (carries: [string, number | null][]): BagClub[] => carries.map(([name, carry], i) => ({ id: `c${i}`, name, carry }));

describe('the standard bag', () => {
  it('has 13 clubs, driver to putter, with no carries yet', () => {
    expect(DEFAULT_BAG.map((c) => c.name)).toEqual([
      'Driver',
      '3-wood',
      '5-wood',
      '4-hybrid',
      '5-iron',
      '6-iron',
      '7-iron',
      '8-iron',
      '9-iron',
      'Pitching wedge',
      'Gap wedge',
      'Sand wedge',
      'Putter',
    ]);
    expect(DEFAULT_BAG.every((c) => c.carry === null)).toBe(true);
    expect(new Set(DEFAULT_BAG.map((c) => c.id)).size).toBe(13);
  });

  it('allows up to 14 clubs, as the rules do', () => {
    expect(MAX_CLUBS).toBe(14);
  });
});

describe('picking a club for a distance', () => {
  const b = bag([
    ['Driver', 200],
    ['7-iron', 135],
    ['8-iron', 125],
    ['9-iron', 115],
    ['Pitching wedge', 100],
    ['Putter', null],
  ]);

  it('picks the shortest club whose carry reaches the flag', () => {
    expect(clubFor(130, b)).toEqual({ club: b[1], short: false });
    expect(clubFor(125, b)?.club.name).toBe('8-iron');
    expect(clubFor(126, b)?.club.name).toBe('7-iron');
  });

  it('picks the shortest club when the flag is closer than every carry', () => {
    expect(clubFor(60, b)).toEqual({ club: b[4], short: false });
  });

  it('gives the longest club, and says so, when nothing reaches', () => {
    expect(clubFor(230, b)).toEqual({ club: b[0], short: true });
  });

  it('never picks the putter, whatever carry it has', () => {
    const withPutter = bag([
      ['9-iron', 115],
      ['Putter', 20],
    ]);
    expect(clubFor(15, withPutter)?.club.name).toBe('9-iron');
    expect(clubFor(15, bag([['Putter', 20]]))).toBeNull();
  });

  it('skips clubs with no carry saved', () => {
    const some = bag([
      ['6-iron', null],
      ['7-iron', 135],
    ]);
    expect(clubFor(140, some)).toEqual({ club: some[1], short: true });
  });

  it('gives nothing when no carries are saved', () => {
    expect(clubFor(130, DEFAULT_BAG)).toBeNull();
  });

  it('gives nothing for a distance that is not a positive number', () => {
    expect(clubFor(0, b)).toBeNull();
    expect(clubFor(-5, b)).toBeNull();
    expect(clubFor(Number.NaN, b)).toBeNull();
  });
});

describe('reading a typed carry', () => {
  it('reads whole metres from 10 to 350', () => {
    expect(parseCarry('135')).toEqual({ carry: 135 });
    expect(parseCarry(' 10 ')).toEqual({ carry: 10 });
    expect(parseCarry('350')).toEqual({ carry: 350 });
  });

  it('takes a blank as not known yet', () => {
    expect(parseCarry('')).toEqual({ carry: null });
    expect(parseCarry('   ')).toEqual({ carry: null });
  });

  it('refuses anything else, with the reason', () => {
    for (const t of ['9', '351', '135.5', '135m', 'abc', '-20', '1e2']) {
      expect(parseCarry(t)).toEqual({ error: 'Whole metres, from 10 to 350.' });
    }
  });
});

describe('the bag form', () => {
  it('turns the bag into rows to edit, with blank carries as empty text', () => {
    expect(
      bagRows([
        { id: 'a', name: '7-iron', carry: 135 },
        { id: 'b', name: 'Putter', carry: null },
      ]),
    ).toEqual([
      { id: 'a', name: '7-iron', carry: '135' },
      { id: 'b', name: 'Putter', carry: '' },
    ]);
  });

  it('reads the rows back, trimming names', () => {
    expect(
      readBagRows([
        { id: 'a', name: ' 7-iron ', carry: '135' },
        { id: 'b', name: 'Putter', carry: '' },
      ]),
    ).toEqual({
      bag: [
        { id: 'a', name: '7-iron', carry: 135 },
        { id: 'b', name: 'Putter', carry: null },
      ],
      errors: {},
    });
  });

  it('skips a row with no name and no carry, such as a club just added', () => {
    expect(readBagRows([{ id: 'n', name: '  ', carry: '' }])).toEqual({ bag: [], errors: {} });
  });

  it('asks for a name when a row has a carry but no name', () => {
    expect(readBagRows([{ id: 'n', name: '', carry: '120' }])).toEqual({ bag: [], errors: { n: 'Give this club a name.' } });
  });

  it('gives the reason when a carry is not whole metres from 10 to 350', () => {
    expect(readBagRows([{ id: 'a', name: '7-iron', carry: '1350' }])).toEqual({ bag: [], errors: { a: 'Whole metres, from 10 to 350.' } });
  });
});
