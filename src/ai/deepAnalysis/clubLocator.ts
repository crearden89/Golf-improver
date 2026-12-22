/**
 * Step 4, marking the club (spec 8 and the upgrade design of 22/12/2026): up to 48 gridded stills of
 * one swing go to Claude in one request. It gives the clubhead's place on each, and the app turns those
 * into video pixels and joins them into the path the coach player draws. Loaded only when the step
 * runs, like the AI coach review.
 */
import type { ClubMark, DeepSwing, Handedness } from '../../domain/types';
import type { Pt } from '../../domain/deepMetrics';
import { cleanClubPath, pickLocatorFrames } from '../../domain/clubPath';
import { ChargedError } from '../reviewMeta';
import { askClaude, type ClaudeReply, type Picture } from './claude';
import type { ClubFound } from './claudeSteps';
import { CLUB_LOCATOR_SCHEMA, clubLocatorSystemPrompt, clubLocatorUserPrompt } from './prompts';
import type { Box } from './camera';
import { drawStill, stillLayout, swingCrop, type StillLayout } from './stills';
import type { VideoFrames } from './video';

/** The grid's spacing, in the still's own pixels. */
const GRID_PX = 100;
/** Room for the grid's labels along the top and left, and the caption along the bottom. */
const MARGIN = { left: 52, top: 26, bottom: 30 } as const;

export const layoutForLocator = (crop: Box): StillLayout => stillLayout(crop, MARGIN);

/**
 * Where the grid lines go, in the still's own pixels, which are also their labels. Claude reads places
 * best in the pixels of the picture it's looking at, so what it sees and what the labels say agree.
 */
export function gridLines(L: StillLayout): { xs: number[]; ys: number[] } {
  const lines = (from: number, length: number) => {
    const out: number[] = [];
    for (let v = (Math.floor(from / GRID_PX) + 1) * GRID_PX; v < from + length; v += GRID_PX) out.push(v);
    return out;
  };
  return { xs: lines(L.picture.x, L.picture.width), ys: lines(L.picture.y, L.picture.height) };
}

/** One frame as Claude sees it: the crop, a light yellow grid with red labels, and "Frame n · t s" along the bottom. */
export function drawLocatorFrame(source: CanvasImageSource, L: StillLayout, index: number, timeS: number): string {
  return drawStill(source, L, (ctx) => {
    const { xs, ys } = gridLines(L);
    const { x: left, y: top, width, height } = L.picture;
    // Thin and see-through, so a line never hides a faint club.
    ctx.strokeStyle = 'rgba(255, 221, 0, 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const x of xs) {
      ctx.moveTo(x + 0.5, top);
      ctx.lineTo(x + 0.5, top + height);
    }
    for (const y of ys) {
      ctx.moveTo(left, y + 0.5);
      ctx.lineTo(left + width, y + 0.5);
    }
    ctx.stroke();

    ctx.fillStyle = '#d00000';
    ctx.font = 'bold 16px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (const x of xs) {
      // Cut off at the still's edge, "800" would read as "80": better no label than a wrong one.
      if (x + ctx.measureText(String(x)).width / 2 < L.width) ctx.fillText(String(x), x, top / 2);
    }
    ctx.textAlign = 'right';
    for (const y of ys) ctx.fillText(String(y), left - 5, y);

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Frame ${index} · ${timeS.toFixed(3)} s`, 6, L.height - MARGIN.bottom / 2);
  });
}

const STATUSES = ['visible', 'blurred', 'hidden', 'offFrame'] as const;
const CONFIDENCES = ['low', 'medium', 'high'] as const;
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * spec 8.3: Claude's answer to clip-frame marks in video pixels. Each frame number goes back to its
 * clip frame. A position is kept only where Claude says it saw the club and it lies on the picture it
 * was shown; anything else is a gap. Entries that don't fit the schema are left out. With nothing to
 * use, it says so, with what the reply cost.
 */
export function readLocatorReply(reply: ClaudeReply, sent: { index: number; frame: number; time: number }[], L: StillLayout): ClubMark[] {
  const unusable = () => new ChargedError('The AI coach replied in an unexpected format. Try again.', reply);
  const frames = (reply.result as { frames?: unknown } | null)?.frames;
  if (!Array.isArray(frames)) throw unusable();
  const { x: left, y: top, width, height } = L.picture;
  const byIndex = new Map(sent.map((s) => [s.index, s]));
  const marks = new Map<number, ClubMark>();
  for (const entry of frames as Record<string, unknown>[]) {
    const s = byIndex.get(entry?.index as number);
    const { status, x, y } = entry ?? {};
    if (!s || marks.has(s.index) || !isOneOf(STATUSES, status) || typeof x !== 'number' || typeof y !== 'number') continue;
    const confidence = isOneOf(CONFIDENCES, entry.confidence) ? entry.confidence : 'low';
    let mark: ClubMark = { frame: s.frame, time: s.time, status, pos: null, confidence };
    if (status === 'visible' || status === 'blurred') {
      const onPicture = x >= left && x <= left + width && y >= top && y <= top + height;
      if (onPicture) {
        const [fx, fy] = L.toFrame([x, y]);
        mark = { ...mark, pos: [r1(fx), r1(fy)] };
      } else mark = { ...mark, status: x < 0 || y < 0 ? 'hidden' : 'offFrame' };
    }
    marks.set(s.index, mark);
  }
  if (marks.size === 0) throw unusable();
  return [...marks.values()].sort((a, b) => a.frame - b.frame);
}

export interface LocateClubInput {
  apiKey: string;
  video: VideoFrames;
  swing: DeepSwing;
  handedness: Handedness;
  signal: AbortSignal;
  /** Frames drawn so far, for the step's frame counter. */
  onFrame?(done: number, total: number): void;
  /** The frames are drawn and the request has gone to Claude. */
  onSend?(): void;
}

/** spec 8: mark the clubhead on one swing and clean the marks into its path. */
export async function locateClub(input: LocateClubInput): Promise<ClubFound> {
  const { video: v, swing, signal } = input;
  const L = layoutForLocator(swingCrop(swing, v.width, v.height));
  const sent = pickLocatorFrames(swing.times, v.fps, swing.window).map((frame, k) => ({ index: k + 1, frame, time: frame / v.fps }));
  const pictures: Picture[] = [];
  for (const s of sent) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    pictures.push({ label: `Frame ${s.index}:`, base64: drawLocatorFrame(await v.frame(s.frame), L, s.index, s.time) });
    input.onFrame?.(s.index, sent.length);
  }
  input.onSend?.();
  const reply = await askClaude({
    apiKey: input.apiKey,
    system: clubLocatorSystemPrompt(),
    text: clubLocatorUserPrompt(
      sent.map(({ index, time }) => ({ index, time })),
      input.handedness,
      'downTheLine',
      { width: L.width, height: L.height },
    ),
    pictures,
    schema: CLUB_LOCATOR_SCHEMA as unknown as Record<string, unknown>,
    signal,
  });
  const marks = readLocatorReply(reply, sent, L);
  const handsAt = (f: number): Pt | null => {
    const k = f - swing.window.startFrame;
    const a = swing.frames.left_wrist?.[k];
    const b = swing.frames.right_wrist?.[k];
    return a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : null;
  };
  return { clubPath: cleanClubPath(marks, handsAt, v.fps, v.height), model: reply.model, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens };
}
