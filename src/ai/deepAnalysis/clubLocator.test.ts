import { describe, expect, it } from 'vitest';
import { locatorCrop, locatorLayout, readLocatorReply } from './clubLocator';
import { ReviewError } from '../reviewMeta';

describe('the picture Claude is shown (spec 8.2)', () => {
  it('crops to the golfer at address and at the top, plus 35% on every side, inside the frame', () => {
    const address = { x0: 400, y0: 500, x1: 700, y1: 1600 };
    const top = { x0: 350, y0: 300, x1: 800, y1: 1600 };
    // Together 450 × 1300 px: 157.5 px more each side, 455 px more above and below.
    expect(locatorCrop([address, top], 1080, 1920)).toEqual({ x0: 192, y0: 0, x1: 958, y1: 1920 });
  });

  it('uses the whole frame when the golfer wasn’t found', () => {
    expect(locatorCrop([null, null], 1080, 1920)).toEqual({ x0: 0, y0: 0, x1: 1080, y1: 1920 });
  });

  it('makes the long side 768 px, with grid lines every 100 frame pixels labelled in frame pixels', () => {
    const L = locatorLayout({ x0: 192, y0: 0, x1: 958, y1: 1920 });
    expect(Math.max(L.width, L.height)).toBe(768);
    expect(L.xs).toEqual([200, 300, 400, 500, 600, 700, 800, 900]);
    expect(L.ys).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900]);
    // The crop's corners land on the picture's corners.
    expect(L.toCanvas([192, 0])).toEqual([L.picture.x, L.picture.y]);
    const [x, y] = L.toCanvas([958, 1920]);
    expect(x).toBeCloseTo(L.picture.x + L.picture.width, 6);
    expect(y).toBeCloseTo(L.picture.y + L.picture.height, 6);
    // Labels sit outside the picture, so they never hide the club; the caption has its own strip.
    expect(L.picture.x).toBeGreaterThan(0);
    expect(L.picture.y).toBeGreaterThan(0);
    expect(L.height - (L.picture.y + L.picture.height)).toBeGreaterThan(0);
  });
});

describe('reading Claude’s marks (spec 8.3)', () => {
  const sent = [
    { index: 1, frame: 306, time: 10.2 },
    { index: 2, frame: 315, time: 10.5 },
    { index: 3, frame: 324, time: 10.8 },
    { index: 4, frame: 333, time: 11.1 },
    { index: 5, frame: 342, time: 11.4 },
  ];
  const crop = { x0: 192, y0: 0, x1: 958, y1: 1920 };

  it('turns each frame number back into a clip frame, with a position only where the club was seen', () => {
    const marks = readLocatorReply(
      {
        frames: [
          { index: 1, status: 'visible', x: 320, y: 1555, confidence: 'high' },
          { index: 2, status: 'blurred', x: 480.5, y: 1410, confidence: 'medium' },
          { index: 3, status: 'hidden', x: -1, y: -1, confidence: 'low' },
          { index: 4, status: 'offFrame', x: -1, y: -1, confidence: 'medium' },
        ],
      },
      sent,
      crop,
    );
    expect(marks).toEqual([
      { frame: 306, time: 10.2, status: 'visible', pos: [320, 1555], confidence: 'high' },
      { frame: 315, time: 10.5, status: 'blurred', pos: [480.5, 1410], confidence: 'medium' },
      { frame: 324, time: 10.8, status: 'hidden', pos: null, confidence: 'low' },
      { frame: 333, time: 11.1, status: 'offFrame', pos: null, confidence: 'medium' },
    ]);
  });

  it('never trusts a position Claude couldn’t have seen', () => {
    const marks = readLocatorReply(
      {
        frames: [
          { index: 1, status: 'visible', x: -1, y: -1, confidence: 'high' }, // "seen" with no position
          { index: 2, status: 'visible', x: 100, y: 900, confidence: 'high' }, // left of the picture
          { index: 9, status: 'visible', x: 500, y: 900, confidence: 'high' }, // no such frame
          { index: 3, status: 'visible', x: 500, y: 900, confidence: 'sure' }, // not a confidence
          { index: 3, status: 'visible', x: 600, y: 800, confidence: 'high' }, // the same frame again
          { index: 4, status: 'gone', x: 500, y: 900, confidence: 'high' },
          { index: 5, status: 'visible', x: '500', y: 900, confidence: 'high' },
        ],
      },
      sent,
      crop,
    );
    expect(marks).toEqual([
      { frame: 306, time: 10.2, status: 'hidden', pos: null, confidence: 'high' },
      { frame: 315, time: 10.5, status: 'offFrame', pos: null, confidence: 'high' },
      { frame: 324, time: 10.8, status: 'visible', pos: [500, 900], confidence: 'low' },
    ]);
  });

  it('says so in plain words when the reply isn’t a list of frames', () => {
    expect(() => readLocatorReply({ marks: [] }, sent, crop)).toThrow(ReviewError);
    expect(() => readLocatorReply(null, sent, crop)).toThrow('unexpected format');
    expect(() => readLocatorReply({ frames: [{ index: 9, status: 'visible', x: 1, y: 1, confidence: 'high' }] }, sent, crop)).toThrow('unexpected format');
  });
});
