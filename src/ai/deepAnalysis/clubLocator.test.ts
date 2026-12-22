import { describe, expect, it } from 'vitest';
import { gridLines, layoutForLocator, readLocatorReply } from './clubLocator';
import { ChargedError } from '../reviewMeta';

/** A crop of 1000 × 1800 video pixels, drawn at 0.68: the picture is 680 × 1224 at (52, 26) on a 732 × 1280 still. */
const L = layoutForLocator({ x0: 100, y0: 200, x1: 1100, y1: 2000 });

describe('the picture Claude is shown (spec 8.2, upgrade design)', () => {
  it('has a grid line every 100 of its own pixels, so what Claude measures and what the labels say agree', () => {
    expect([L.width, L.height]).toEqual([732, 1280]);
    expect(gridLines(L)).toEqual({ xs: [100, 200, 300, 400, 500, 600, 700], ys: [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200] });
  });

  it('keeps the labels and the caption off the picture, so they never hide the club', () => {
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
  const reply = (result: unknown) => ({ result, model: 'claude-test', inputTokens: 66000, outputTokens: 3000 });

  it('turns each frame number back into a clip frame and each position into video pixels', () => {
    const marks = readLocatorReply(
      reply({
        frames: [
          { index: 1, status: 'visible', x: 392, y: 638, confidence: 'high' }, // the middle of the picture
          { index: 2, status: 'blurred', x: 100.5, y: 1200, confidence: 'medium' },
          { index: 3, status: 'hidden', x: -1, y: -1, confidence: 'low' },
          { index: 4, status: 'offFrame', x: -1, y: -1, confidence: 'medium' },
        ],
      }),
      sent,
      L,
    );
    expect(marks).toEqual([
      { frame: 306, time: 10.2, status: 'visible', pos: [600, 1100], confidence: 'high' },
      // (100.5 − 52) ÷ 0.68 + 100 and (1200 − 26) ÷ 0.68 + 200, to 0.1 px.
      { frame: 315, time: 10.5, status: 'blurred', pos: [171.3, 1926.5], confidence: 'medium' },
      { frame: 324, time: 10.8, status: 'hidden', pos: null, confidence: 'low' },
      { frame: 333, time: 11.1, status: 'offFrame', pos: null, confidence: 'medium' },
    ]);
  });

  it('never trusts a position Claude couldn’t have seen', () => {
    const marks = readLocatorReply(
      reply({
        frames: [
          { index: 1, status: 'visible', x: -1, y: -1, confidence: 'high' }, // "seen" with no position
          { index: 2, status: 'visible', x: 20, y: 900, confidence: 'high' }, // on the labels, left of the picture
          { index: 9, status: 'visible', x: 500, y: 900, confidence: 'high' }, // no such frame
          { index: 3, status: 'visible', x: 392, y: 638, confidence: 'sure' }, // not a confidence
          { index: 3, status: 'visible', x: 600, y: 800, confidence: 'high' }, // the same frame again
          { index: 4, status: 'gone', x: 500, y: 900, confidence: 'high' },
          { index: 5, status: 'visible', x: '500', y: 900, confidence: 'high' },
        ],
      }),
      sent,
      L,
    );
    expect(marks).toEqual([
      { frame: 306, time: 10.2, status: 'hidden', pos: null, confidence: 'high' },
      { frame: 315, time: 10.5, status: 'offFrame', pos: null, confidence: 'high' },
      { frame: 324, time: 10.8, status: 'visible', pos: [600, 1100], confidence: 'low' },
    ]);
  });

  it('says so in plain words when nothing in the reply can be used, with what it cost', () => {
    const failure = (result: unknown): unknown => {
      try {
        return readLocatorReply(reply(result), sent, L);
      } catch (e) {
        return e;
      }
    };
    for (const nothing of [{ marks: [] }, null, { frames: [] }, { frames: [{ index: 9, status: 'visible', x: 60, y: 60, confidence: 'high' }] }]) {
      const e = failure(nothing);
      expect(e).toBeInstanceOf(ChargedError);
      expect(e).toMatchObject({
        message: 'The AI coach replied in an unexpected format. Try again.',
        spent: { model: 'claude-test', inputTokens: 66000, outputTokens: 3000 },
      });
    }
  });
});
