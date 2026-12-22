/**
 * The still pictures Claude is sent (spec 8.2 and the upgrade design of 22/12/2026): one crop for the
 * whole swing, with room for the club all the way round, at a size where a faint, fast club still
 * shows. The club step draws a grid on its stills; the coaching step keeps its own clean.
 */
import type { Joint2D, Pt } from '../../domain/deepMetrics';
import type { DeepSwing } from '../../domain/types';
import { golferBox } from './assemble';
import type { Box } from './camera';

/**
 * Room around the golfer, as parts of their height. The spec's 35% of the box's own width cut the
 * club off, because a golfer is narrow and a club isn't. Below their feet there's less to see, but going
 * back and just before impact the club comes towards the camera, which puts it lower in the picture.
 */
const PAD = { side: 0.5, above: 0.5, below: 0.2 } as const;
/** The whole still's long side, margins and all: under the size where the API would shrink it. */
const LONG_SIDE_PX = 1280;
/** Wide enough for the longest caption on a narrow or small clip. */
const MIN_WIDTH_PX = 320;
/** Light enough to send, and not so heavily squeezed that a thin shaft breaks up. */
const JPEG_QUALITY = 0.85;

/** The golfer's box at address and at the top, together, plus room for the club, in whole frame pixels. */
export function clubCrop(boxes: (Box | null)[], frameW: number, frameH: number): Box {
  const found = boxes.filter((b): b is Box => b !== null);
  if (found.length === 0) return { x0: 0, y0: 0, x1: frameW, y1: frameH };
  const x0 = Math.min(...found.map((b) => b.x0));
  const y0 = Math.min(...found.map((b) => b.y0));
  const x1 = Math.max(...found.map((b) => b.x1));
  const y1 = Math.max(...found.map((b) => b.y1));
  const height = y1 - y0;
  return {
    x0: Math.max(0, Math.floor(x0 - PAD.side * height)),
    y0: Math.max(0, Math.floor(y0 - PAD.above * height)),
    x1: Math.min(frameW, Math.ceil(x1 + PAD.side * height)),
    y1: Math.min(frameH, Math.ceil(y1 + PAD.below * height)),
  };
}

/** The one crop for a swing's stills, so a change from one to the next is the golfer's, not the crop's. */
export function swingCrop(swing: Pick<DeepSwing, 'window' | 'keyFrames' | 'frames'>, frameW: number, frameH: number): Box {
  const boxes = [swing.keyFrames.address[1], swing.keyFrames.top].map((f) => golferBox(jointsAt(swing, f), frameW, frameH));
  return clubCrop(boxes, frameW, frameH);
}

/** A window frame's tracked joints, in video pixels. */
function jointsAt(swing: Pick<DeepSwing, 'window' | 'frames'>, frame: number): Partial<Record<Joint2D, Pt>> {
  const k = frame - swing.window.startFrame;
  const out: Partial<Record<Joint2D, Pt>> = {};
  for (const [joint, series] of Object.entries(swing.frames) as [Joint2D, (Pt | null)[]][]) {
    const p = series[k];
    if (p) out[joint] = p;
  }
  return out;
}

/** Room outside the picture for labels and a caption, so they never hide the club. */
export interface Margin {
  left: number;
  top: number;
  bottom: number;
}

export interface StillLayout {
  crop: Box;
  /** The whole still, in its own pixels. */
  width: number;
  height: number;
  /** Where the cropped frame sits on it. */
  picture: { x: number; y: number; width: number; height: number };
  /** A place on the still, in its own pixels, as a place on the video frame. */
  toFrame(p: Pt): Pt;
}

/** The still's size: 1280 px on the long side, or less for a small clip, which enlarging wouldn't sharpen. */
export function stillLayout(crop: Box, margin: Margin): StillLayout {
  const cw = crop.x1 - crop.x0;
  const ch = crop.y1 - crop.y0;
  const s = Math.min(1, (LONG_SIDE_PX - margin.left) / cw, (LONG_SIDE_PX - margin.top - margin.bottom) / ch);
  const picture = { x: margin.left, y: margin.top, width: Math.round(cw * s), height: Math.round(ch * s) };
  return {
    crop,
    width: Math.max(MIN_WIDTH_PX, picture.x + picture.width),
    height: picture.y + picture.height + margin.bottom,
    picture,
    toFrame: ([x, y]) => [crop.x0 + ((x - picture.x) * cw) / picture.width, crop.y0 + ((y - picture.y) * ch) / picture.height],
  };
}

let canvas: HTMLCanvasElement | null = null;

/** Draw one video frame's crop, let the step add its labels if it has any, and return the JPEG as base64. */
export function drawStill(source: CanvasImageSource, L: StillLayout, addLabels?: (ctx: CanvasRenderingContext2D) => void): string {
  canvas ??= document.createElement('canvas');
  canvas.width = L.width;
  canvas.height = L.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not available.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, L.width, L.height);
  // The shaft is only a few pixels wide, so shrink the frame as smoothly as the browser can.
  ctx.imageSmoothingQuality = 'high';
  const { crop, picture } = L;
  ctx.drawImage(source, crop.x0, crop.y0, crop.x1 - crop.x0, crop.y1 - crop.y0, picture.x, picture.y, picture.width, picture.height);
  addLabels?.(ctx);
  return canvas.toDataURL('image/jpeg', JPEG_QUALITY).split(',')[1];
}
