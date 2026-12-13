/**
 * Step 4, marking the club (spec 8): about 30 gridded stills of one swing go to Claude in one
 * request; it reads the clubhead's position off the grid, and the app joins its marks into the path
 * the coach player draws. Loaded only when the step runs, like the AI coach review.
 */
import type { ClubMark, ClubPath, DeepSwing, Handedness } from '../../domain/types';
import type { Joint2D, Pt } from '../../domain/deepMetrics';
import { cleanClubPath, pickLocatorFrames } from '../../domain/clubPath';
import { ReviewError } from '../reviewMeta';
import { askClaude } from './claude';
import { CLUB_LOCATOR_SCHEMA, clubLocatorSystemPrompt, clubLocatorUserPrompt } from './prompts';
import { golferBox } from './assemble';
import type { Box } from './camera';
import type { VideoFrames } from './video';

/** spec 8.2: the club reaches well above and beside the golfer. */
const CROP_PAD = 0.35;
/** spec 8.2: the image's long side, and the grid's spacing in frame pixels. */
const LONG_SIDE_PX = 768;
const GRID_PX = 100;
/** Room outside the picture for the labels and the caption, so they never hide the club. */
const MARGIN = { left: 44, top: 22, bottom: 26 } as const;
/** Wide enough for the caption on a narrow crop. */
const MIN_WIDTH_PX = 240;

/** spec 8.2: the golfer's box at address and at the top, together, plus 35% on every side, in whole frame pixels. */
export function locatorCrop(boxes: (Box | null)[], frameW: number, frameH: number): Box {
  const found = boxes.filter((b): b is Box => b !== null);
  if (found.length === 0) return { x0: 0, y0: 0, x1: frameW, y1: frameH };
  const x0 = Math.min(...found.map((b) => b.x0));
  const y0 = Math.min(...found.map((b) => b.y0));
  const x1 = Math.max(...found.map((b) => b.x1));
  const y1 = Math.max(...found.map((b) => b.y1));
  const padX = CROP_PAD * (x1 - x0);
  const padY = CROP_PAD * (y1 - y0);
  return {
    x0: Math.max(0, Math.floor(x0 - padX)),
    y0: Math.max(0, Math.floor(y0 - padY)),
    x1: Math.min(frameW, Math.ceil(x1 + padX)),
    y1: Math.min(frameH, Math.ceil(y1 + padY)),
  };
}

export interface LocatorLayout {
  width: number;
  height: number;
  /** Where the cropped frame sits on the image. */
  picture: { x: number; y: number; width: number; height: number };
  /** Grid lines inside the crop, in frame pixels (they are also the labels). */
  xs: number[];
  ys: number[];
  toCanvas(p: Pt): Pt;
}

/** spec 8.2: the image is 768 px on its long side; the picture fills it, less the label margins. */
export function locatorLayout(crop: Box): LocatorLayout {
  const cw = crop.x1 - crop.x0;
  const ch = crop.y1 - crop.y0;
  const s = Math.min((LONG_SIDE_PX - MARGIN.left) / cw, (LONG_SIDE_PX - MARGIN.top - MARGIN.bottom) / ch);
  const picture = { x: MARGIN.left, y: MARGIN.top, width: Math.round(cw * s), height: Math.round(ch * s) };
  const lines = (from: number, to: number) => {
    const out: number[] = [];
    for (let v = Math.floor(from / GRID_PX) * GRID_PX + GRID_PX; v < to; v += GRID_PX) if (v > from) out.push(v);
    return out;
  };
  const sx = picture.width / cw;
  const sy = picture.height / ch;
  return {
    width: Math.max(MIN_WIDTH_PX, picture.x + picture.width),
    height: picture.y + picture.height + MARGIN.bottom,
    picture,
    xs: lines(crop.x0, crop.x1),
    ys: lines(crop.y0, crop.y1),
    toCanvas: ([x, y]) => [picture.x + (x - crop.x0) * sx, picture.y + (y - crop.y0) * sy],
  };
}

let canvas: HTMLCanvasElement | null = null;

/**
 * spec 8.2: one frame as Claude sees it: the crop, a yellow grid every 100 frame pixels with red
 * labels in frame pixels along the top and left (so the crop doesn't matter), and "Frame n · t s"
 * at the bottom. Returns the JPEG as base64.
 */
export function drawLocatorFrame(source: CanvasImageSource, crop: Box, index: number, timeS: number): string {
  const L = locatorLayout(crop);
  canvas ??= document.createElement('canvas');
  canvas.width = L.width;
  canvas.height = L.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not available.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, L.width, L.height);
  ctx.drawImage(source, crop.x0, crop.y0, crop.x1 - crop.x0, crop.y1 - crop.y0, L.picture.x, L.picture.y, L.picture.width, L.picture.height);

  ctx.strokeStyle = 'rgba(255, 221, 0, 0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const x of L.xs) {
    const cx = Math.round(L.toCanvas([x, crop.y0])[0]) + 0.5;
    ctx.moveTo(cx, L.picture.y);
    ctx.lineTo(cx, L.picture.y + L.picture.height);
  }
  for (const y of L.ys) {
    const cy = Math.round(L.toCanvas([crop.x0, y])[1]) + 0.5;
    ctx.moveTo(L.picture.x, cy);
    ctx.lineTo(L.picture.x + L.picture.width, cy);
  }
  ctx.stroke();

  ctx.fillStyle = '#d00000';
  ctx.font = 'bold 12px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (const x of L.xs) ctx.fillText(String(x), L.toCanvas([x, crop.y0])[0], L.picture.y / 2);
  ctx.textAlign = 'right';
  for (const y of L.ys) ctx.fillText(String(y), L.picture.x - 4, L.toCanvas([crop.x0, y])[1]);

  ctx.fillStyle = '#000000';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Frame ${index} · ${timeS.toFixed(3)} s`, 6, L.height - MARGIN.bottom / 2);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

const STATUSES = ['visible', 'blurred', 'hidden', 'offFrame'] as const;
const CONFIDENCES = ['low', 'medium', 'high'] as const;
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
const unexpected = () => new ReviewError('The AI coach replied in an unexpected format. Try again.');

/**
 * spec 8.3: Claude's answer to clip-frame marks. Each frame number goes back to its clip frame. A
 * position is kept only where Claude says it saw the club and it lies inside the picture it was
 * shown; anything else is a gap. Entries that don't fit the schema are left out.
 */
export function readLocatorReply(json: unknown, sent: { index: number; frame: number; time: number }[], crop: Box): ClubMark[] {
  const frames = (json as { frames?: unknown } | null)?.frames;
  if (!Array.isArray(frames)) throw unexpected();
  const byIndex = new Map(sent.map((s) => [s.index, s]));
  const marks = new Map<number, ClubMark>();
  for (const entry of frames as Record<string, unknown>[]) {
    const s = byIndex.get(entry?.index as number);
    const { status, x, y } = entry ?? {};
    if (!s || marks.has(s.index) || !isOneOf(STATUSES, status) || typeof x !== 'number' || typeof y !== 'number') continue;
    const confidence = isOneOf(CONFIDENCES, entry.confidence) ? entry.confidence : 'low';
    let mark: ClubMark = { frame: s.frame, time: s.time, status, pos: null, confidence };
    if (status === 'visible' || status === 'blurred') {
      const inside = x >= crop.x0 && x <= crop.x1 && y >= crop.y0 && y <= crop.y1;
      if (inside) mark = { ...mark, pos: [x, y] };
      else mark = { ...mark, status: x < 0 || y < 0 ? 'hidden' : 'offFrame' };
    }
    marks.set(s.index, mark);
  }
  if (marks.size === 0) throw unexpected();
  return [...marks.values()].sort((a, b) => a.frame - b.frame);
}

/** A window frame's tracked joints, in video pixels. */
function jointsAt(swing: DeepSwing, frame: number): Partial<Record<Joint2D, Pt>> {
  const k = frame - swing.window.startFrame;
  const out: Partial<Record<Joint2D, Pt>> = {};
  for (const [joint, series] of Object.entries(swing.frames) as [Joint2D, (Pt | null)[]][]) {
    const p = series[k];
    if (p) out[joint] = p;
  }
  return out;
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
export async function locateClub(input: LocateClubInput): Promise<{ clubPath: ClubPath; model: string; inputTokens: number; outputTokens: number }> {
  const { video: v, swing, signal } = input;
  const frames = pickLocatorFrames(swing.times, v.fps, swing.window);
  const crop = locatorCrop(
    [swing.keyFrames.address[1], swing.keyFrames.top].map((f) => golferBox(jointsAt(swing, f), v.width, v.height)),
    v.width,
    v.height,
  );
  const sent = frames.map((frame, k) => ({ index: k + 1, frame, time: frame / v.fps }));
  const images: string[] = [];
  for (const s of sent) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    images.push(drawLocatorFrame(await v.frame(s.frame), crop, s.index, s.time));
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
    ),
    imagesBase64: images,
    schema: CLUB_LOCATOR_SCHEMA as unknown as Record<string, unknown>,
    signal,
  });
  const marks = readLocatorReply(reply.result, sent, crop);
  const handsAt = (f: number): Pt | null => {
    const k = f - swing.window.startFrame;
    const a = swing.frames.left_wrist?.[k];
    const b = swing.frames.right_wrist?.[k];
    return a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : null;
  };
  return { clubPath: cleanClubPath(marks, handsAt, v.fps, v.height), model: reply.model, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens };
}
