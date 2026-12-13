/**
 * Lines drawn on the swing (spec 11): shared by the tracking-check stills, the coach player and
 * the report's stills, so all three look the same. Coloured by lead and trail through sides(),
 * never by left and right, so the colours mean the same thing for every golfer.
 */
import type { Joint2D, Pt } from '../domain/deepMetrics';
import type { DeepSwing, Handedness } from '../domain/types';
import { sides } from '../domain/handedness';

/** spec 11: the only colours Deep analysis adds to the app. The outline keeps lines visible on sky and grass. */
export const OVERLAY_COLOURS = { lead: '#FF8C1A', trail: '#22D3EE', back: '#FFFFFF', club: '#DCFF00', outline: '#0b0f0d' } as const;

/** The body's colours. The player and the tracking check use OVERLAY_COLOURS; the report draws it all white (spec 12). */
export interface BodyColours {
  lead: string;
  trail: string;
  back: string;
}

type Anchor = Joint2D | 'hips' | 'shoulders' | 'head';
export interface Segment {
  from: Anchor;
  to: Anchor;
  colour: string;
  thin?: boolean;
}

/** spec 11: both arms and legs, a thin shoulder line and hip line, and the back (hips → shoulders → head). */
export function bodySegments(h: Handedness, colours: BodyColours = OVERLAY_COLOURS): Segment[] {
  const { leadSide, trailSide } = sides(h);
  const limbs = (s: 'left' | 'right', colour: string): Segment[] => [
    { from: `${s}_shoulder`, to: `${s}_elbow`, colour },
    { from: `${s}_elbow`, to: `${s}_wrist`, colour },
    { from: `${s}_hip`, to: `${s}_knee`, colour },
    { from: `${s}_knee`, to: `${s}_ankle`, colour },
  ];
  return [
    { from: 'left_shoulder', to: 'right_shoulder', colour: colours.back, thin: true },
    { from: 'left_hip', to: 'right_hip', colour: colours.back, thin: true },
    ...limbs(trailSide, colours.trail),
    ...limbs(leadSide, colours.lead),
    { from: 'hips', to: 'shoulders', colour: colours.back },
    { from: 'shoulders', to: 'head', colour: colours.back },
  ];
}

const DOT_PARTS = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'] as const;

/** A crop of the frame in frame pixels: x0 and y0 included, x1 and y1 not. */
export interface Crop {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * spec 12: a still cropped to the golfer and the ball, with a margin of 15% of their size, grown to
 * the still's shape (width ÷ height) and kept inside the frame.
 */
export function cropAround(points: Pt[], frameW: number, frameH: number, aspect: number, pad = 0.15): Crop {
  if (points.length === 0) return { x0: 0, y0: 0, x1: frameW, y1: frameH };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const margin = pad * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  let x0 = Math.min(...xs) - margin;
  let y0 = Math.min(...ys) - margin;
  let w = Math.max(...xs) + margin - x0;
  let h = Math.max(...ys) + margin - y0;
  if (w / h < aspect) {
    x0 -= (h * aspect - w) / 2;
    w = h * aspect;
  } else {
    y0 -= (w / aspect - h) / 2;
    h = w / aspect;
  }
  const k = Math.min(1, frameW / w, frameH / h);
  if (k < 1) {
    x0 += (w - w * k) / 2;
    y0 += (h - h * k) / 2;
    w *= k;
    h *= k;
  }
  x0 = Math.min(Math.max(0, x0), frameW - w);
  y0 = Math.min(Math.max(0, y0), frameH - h);
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

/** Where a frame pixel lands on the canvas: x × scale + dx. */
export interface View {
  scale: number;
  dx: number;
  dy: number;
}

const mid = (a: Pt | undefined, b: Pt | undefined): Pt | undefined => (a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : undefined);

function anchor(points: Partial<Record<Joint2D, Pt>>, a: Anchor): Pt | undefined {
  if (a === 'hips') return mid(points.left_hip, points.right_hip);
  if (a === 'shoulders') return mid(points.left_shoulder, points.right_shoulder);
  if (a === 'head') return mid(points.left_ear, points.right_ear);
  return points[a];
}

/** A frame pixel's place on the canvas. */
const toCanvas = (p: Pt, view: View): Pt => [p[0] * view.scale + view.dx, p[1] * view.scale + view.dy];

/**
 * Canvas pixels per pixel of a 1920 px tall frame. Sizes below are set for a 1920 px frame, as the
 * session's coach video (render.py), and scale with it, so a still and the player look alike.
 * weight thickens everything for a video shown small on a phone.
 */
const unitFor = (view: View, frameHeight: number, weight: number) => (frameHeight / 1920) * view.scale * weight;

/** Draw the golfer's lines and joint dots (spec 11). */
export function drawBody(
  ctx: CanvasRenderingContext2D,
  points: Partial<Record<Joint2D, Pt>>,
  h: Handedness,
  view: View,
  frameHeight: number,
  weight = 1,
  colours: BodyColours = OVERLAY_COLOURS,
): void {
  const unit = unitFor(view, frameHeight, weight);
  const width = Math.max(1.5, 7 * unit);
  const at = (p: Pt): Pt => toCanvas(p, view);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of bodySegments(h, colours)) {
    const a = anchor(points, s.from);
    const b = anchor(points, s.to);
    if (!a || !b) continue;
    const w = s.thin ? width * 0.5 : width;
    const [ax, ay] = at(a);
    const [bx, by] = at(b);
    for (const [colour, lw] of [
      [OVERLAY_COLOURS.outline, w + Math.max(1.5, 3 * unit)],
      [s.colour, w],
    ] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }
  const { leadSide, trailSide } = sides(h);
  const dots: [Pt | undefined, string][] = [
    ...DOT_PARTS.map((part): [Pt | undefined, string] => [points[`${trailSide}_${part}`], colours.trail]),
    ...DOT_PARTS.map((part): [Pt | undefined, string] => [points[`${leadSide}_${part}`], colours.lead]),
    [anchor(points, 'head'), colours.back],
  ];
  ctx.lineWidth = Math.max(1, 2 * unit);
  ctx.strokeStyle = OVERLAY_COLOURS.outline;
  for (const [p, colour] of dots) {
    if (!p) continue;
    const [x, y] = at(p);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, width * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** The joints found on a clip frame, from a saved swing's drawing landmarks. */
export function pointsAt(swing: DeepSwing, frame: number): Partial<Record<Joint2D, Pt>> {
  const i = frame - swing.window.startFrame;
  const out: Partial<Record<Joint2D, Pt>> = {};
  for (const [j, series] of Object.entries(swing.frames) as [Joint2D, (Pt | null)[]][]) {
    const p = series[i];
    if (p) out[j] = p;
  }
  return out;
}

/** spec "User flow" 3.2 and 12: the three key moments shown as stills. */
export function keyStills(swing: DeepSwing): { name: 'Set-up' | 'Top' | 'Impact'; frame: number }[] {
  const [a0, a1] = swing.keyFrames.address;
  return [
    { name: 'Set-up', frame: Math.round((a0 + a1) / 2) },
    { name: 'Top', frame: swing.keyFrames.top },
    { name: 'Impact', frame: swing.keyFrames.impact },
  ];
}

/** The app's red (the mark colour) for the ring on the ball (spec 11), read from the page's tokens. */
function markColour(): string {
  const v = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue('--color-mark').trim();
  return v || '#b42318';
}

/** spec 11: a red ring on the ball while it sits on the mat. */
export function drawBallRing(ctx: CanvasRenderingContext2D, ball: Pt, view: View, frameHeight: number, weight = 1): void {
  const unit = unitFor(view, frameHeight, weight);
  const [x, y] = toCanvas(ball, view);
  ctx.save();
  for (const [colour, width] of [
    [OVERLAY_COLOURS.outline, Math.max(2.5, 7 * unit)],
    [markColour(), Math.max(1.5, 4 * unit)],
  ] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(5, 22 * unit), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function tracePath(ctx: CanvasRenderingContext2D, points: Pt[], view: View): void {
  ctx.beginPath();
  points.forEach((p, i) => {
    const [x, y] = toCanvas(p, view);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
}

/** A line with a soft glow: wide see-through strokes under a solid one, cheaper on a phone than a canvas shadow. */
function glowLine(ctx: CanvasRenderingContext2D, points: Pt[], view: View, unit: number, strokes: readonly (readonly [width: number, alpha: number])[], opacity: number): void {
  for (const [w, a] of strokes) {
    ctx.globalAlpha = a * opacity;
    ctx.lineWidth = Math.max(1, w * unit);
    tracePath(ctx, points, view);
    ctx.stroke();
  }
}

/**
 * spec 11: the clubhead's path as a bright lime line with a soft glow, and a dot on the clubhead
 * now. Each stretch the club was seen is its own line (spec 8: never a curve across a gap).
 * opacity fades it out after the finish. The report draws it in its one accent colour (spec 12).
 */
export function drawClubPath(
  ctx: CanvasRenderingContext2D,
  club: { lines: Pt[][]; head: Pt | null },
  view: View,
  frameHeight: number,
  opacity = 1,
  weight = 1,
  colour: string = OVERLAY_COLOURS.club,
): void {
  if (opacity <= 0) return;
  const unit = unitFor(view, frameHeight, weight);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colour;
  for (const line of club.lines) {
    if (line.length >= 2)
      glowLine(
        ctx,
        line,
        view,
        unit,
        [
          [23, 0.18],
          [13, 0.35],
          [6, 1],
        ],
        opacity,
      );
  }
  if (club.head) {
    const [x, y] = toCanvas(club.head, view);
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(3, 11 * unit), 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.lineWidth = Math.max(1, 3 * unit);
    ctx.strokeStyle = OVERLAY_COLOURS.outline;
    ctx.stroke();
  }
  ctx.restore();
}

/** spec 11: the white burst ring at the ball at impact, growing and fading through its 0.4 s (progress 0 to 1). */
export function drawBurst(ctx: CanvasRenderingContext2D, ball: Pt, progress: number, view: View, frameHeight: number, weight = 1): void {
  const unit = unitFor(view, frameHeight, weight);
  const [x, y] = toCanvas(ball, view);
  ctx.save();
  ctx.globalAlpha = 0.9 * Math.max(0, 1 - progress);
  ctx.strokeStyle = OVERLAY_COLOURS.back;
  ctx.lineWidth = Math.max(1.5, 6 * unit);
  ctx.beginPath();
  ctx.arc(x, y, Math.max(5, (26 + 57 * progress) * unit), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * spec 11: the red launch line from the ball along its flight so far, with a soft glow and a dot
 * on the ball now. Nothing until the ball has been seen in the air. opacity fades it with the club path.
 */
export function drawLaunchLine(ctx: CanvasRenderingContext2D, points: Pt[], view: View, frameHeight: number, opacity = 1, weight = 1): void {
  if (points.length < 2 || opacity <= 0) return;
  const unit = unitFor(view, frameHeight, weight);
  const red = markColour();
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = red;
  glowLine(
    ctx,
    points,
    view,
    unit,
    [
      [17, 0.3],
      [6, 1],
    ],
    opacity,
  );
  const [x, y] = toCanvas(points[points.length - 1], view);
  ctx.globalAlpha = opacity;
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(2.5, 10 * unit), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
