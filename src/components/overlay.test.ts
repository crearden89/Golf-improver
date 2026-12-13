import { describe, expect, it } from 'vitest';
import type { Joint2D, Pt } from '../domain/deepMetrics';
import type { DeepSwing } from '../domain/types';
import { OVERLAY_COLOURS, bodySegments, cropAround, drawBody, drawBurst, drawClubPath, drawLaunchLine, keyStills, pointsAt, type View } from './overlay';

describe('lead and trail colours (spec 11)', () => {
  it('draws a left-hander’s right arm and leg as the lead side', () => {
    const segs = bodySegments('left');
    const colourOf = (from: string, to: string) => segs.find((s) => s.from === from && s.to === to)?.colour;
    expect(colourOf('right_shoulder', 'right_elbow')).toBe(OVERLAY_COLOURS.lead);
    expect(colourOf('right_knee', 'right_ankle')).toBe(OVERLAY_COLOURS.lead);
    expect(colourOf('left_elbow', 'left_wrist')).toBe(OVERLAY_COLOURS.trail);
    expect(colourOf('left_hip', 'left_knee')).toBe(OVERLAY_COLOURS.trail);
  });
  it('mirrors for a right-hander, so the colours mean the same for every golfer', () => {
    const segs = bodySegments('right');
    expect(segs.find((s) => s.from === 'left_shoulder' && s.to === 'left_elbow')?.colour).toBe(OVERLAY_COLOURS.lead);
    expect(segs.find((s) => s.from === 'right_hip' && s.to === 'right_knee')?.colour).toBe(OVERLAY_COLOURS.trail);
  });
  it('draws arms, legs, a thin shoulder line and hip line, and the back in white', () => {
    const segs = bodySegments('left');
    expect(segs.filter((s) => s.colour === OVERLAY_COLOURS.lead || s.colour === OVERLAY_COLOURS.trail)).toHaveLength(8);
    expect(segs.filter((s) => s.thin).map((s) => `${s.from}-${s.to}`)).toEqual(['left_shoulder-right_shoulder', 'left_hip-right_hip']);
    expect(segs.filter((s) => s.colour === OVERLAY_COLOURS.back && !s.thin).map((s) => `${s.from}-${s.to}`)).toEqual(['hips-shoulders', 'shoulders-head']);
  });
});

describe('cropping a still to the golfer (spec 12)', () => {
  const body: Pt[] = [
    [600, 700],
    [800, 1700],
    [500, 1100],
    [370, 1470], // the ball
  ];
  it('keeps every point, with room around them, at the still’s shape', () => {
    const c = cropAround(body, 1080, 1920, 3 / 4);
    expect((c.x1 - c.x0) / (c.y1 - c.y0)).toBeCloseTo(3 / 4, 2);
    for (const [x, y] of body) {
      expect(x).toBeGreaterThan(c.x0);
      expect(x).toBeLessThan(c.x1);
      expect(y).toBeGreaterThan(c.y0);
      expect(y).toBeLessThan(c.y1);
    }
  });
  it('stays inside the frame, shrinking to fit when it must', () => {
    const c = cropAround([[20, 30], [1060, 1900]], 1080, 1920, 3 / 4);
    expect(c.x0).toBeGreaterThanOrEqual(0);
    expect(c.y0).toBeGreaterThanOrEqual(0);
    expect(c.x1).toBeLessThanOrEqual(1080);
    expect(c.y1).toBeLessThanOrEqual(1920);
    expect((c.x1 - c.x0) / (c.y1 - c.y0)).toBeCloseTo(3 / 4, 2);
  });
  it('uses the whole frame when there are no points', () => {
    expect(cropAround([], 1080, 1920, 9 / 16)).toEqual({ x0: 0, y0: 0, x1: 1080, y1: 1920 });
  });
});

describe('the tracking-check stills (spec "User flow" 3.2)', () => {
  const swing = {
    window: { startFrame: 273, endFrame: 570 },
    keyFrames: { address: [294, 308], takeaway: 315, top: 377, downswingStart: 379, impact: 412, finish: 457 },
    frames: { left_wrist: Array.from({ length: 298 }, (_, i) => (i === 412 - 273 ? [600, 1300] : null)), right_wrist: [] },
  } as unknown as DeepSwing;
  it('shows set-up (the middle of address), the top and impact', () => {
    expect(keyStills(swing)).toEqual([
      { name: 'Set-up', frame: 301 },
      { name: 'Top', frame: 377 },
      { name: 'Impact', frame: 412 },
    ]);
  });
  it('reads the joints on a clip frame, leaving out the ones not found', () => {
    expect(pointsAt(swing, 412)).toEqual({ left_wrist: [600, 1300] });
    expect(pointsAt(swing, 300)).toEqual({});
    expect(pointsAt(swing, 900)).toEqual({});
  });
});

interface Mark {
  op: 'stroke' | 'fill';
  style: string;
  width: number;
  alpha: number;
  lines: Pt[][];
  arcs: { x: number; y: number; r: number }[];
}

/** A stand-in canvas that records each stroke and fill, with the style in force and the shapes in it. */
function recorder() {
  const marks: Mark[] = [];
  const saved: { strokeStyle: string; fillStyle: string; lineWidth: number; globalAlpha: number }[] = [];
  let lines: Pt[][] = [];
  let arcs: Mark['arcs'] = [];
  const ctx = {
    strokeStyle: '#000000',
    fillStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    save() {
      saved.push({ strokeStyle: ctx.strokeStyle, fillStyle: ctx.fillStyle, lineWidth: ctx.lineWidth, globalAlpha: ctx.globalAlpha });
    },
    restore() {
      Object.assign(ctx, saved.pop());
    },
    beginPath() {
      lines = [];
      arcs = [];
    },
    moveTo(x: number, y: number) {
      lines.push([[x, y]]);
    },
    lineTo(x: number, y: number) {
      lines[lines.length - 1].push([x, y]);
    },
    arc(x: number, y: number, r: number) {
      arcs.push({ x, y, r });
    },
    stroke() {
      marks.push({ op: 'stroke', style: ctx.strokeStyle, width: ctx.lineWidth, alpha: ctx.globalAlpha, lines: lines.map((l) => [...l]), arcs: [...arcs] });
    },
    fill() {
      marks.push({ op: 'fill', style: ctx.fillStyle, width: ctx.lineWidth, alpha: ctx.globalAlpha, lines: lines.map((l) => [...l]), arcs: [...arcs] });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, marks };
}

describe('drawing the club, the burst and the launch line (spec 11)', () => {
  const view: View = { scale: 0.5, dx: 10, dy: 20 };
  const on = (p: Pt): Pt => [p[0] * 0.5 + 10, p[1] * 0.5 + 20];
  const before: Pt[] = [
    [100, 100],
    [120, 90],
    [140, 80],
  ];
  const after: Pt[] = [
    [300, 60],
    [320, 70],
  ];

  it('draws each stretch the club was seen on its own, never across a gap, in lime with a glow', () => {
    const { ctx, marks } = recorder();
    drawClubPath(ctx, { lines: [before, after], head: null }, view, 1920);
    const lime = marks.filter((m) => m.op === 'stroke' && m.style === OVERLAY_COLOURS.club);
    expect(lime.length).toBeGreaterThan(0);
    // Every stroke is one stretch: none joins the end of one to the start of the next.
    expect(lime.every((m) => m.lines.length === 1)).toBe(true);
    const solid = lime.filter((m) => m.alpha === 1);
    expect(solid.map((m) => m.lines[0])).toEqual([before.map(on), after.map(on)]);
    // The glow: wider, see-through strokes under each line.
    const glow = lime.filter((m) => m.alpha < 1);
    expect(glow.length).toBeGreaterThan(0);
    expect(Math.min(...glow.map((m) => m.width))).toBeGreaterThan(Math.max(...solid.map((m) => m.width)));
  });
  it('puts a lime dot on the clubhead now', () => {
    const { ctx, marks } = recorder();
    drawClubPath(ctx, { lines: [before], head: [140, 80] }, view, 1920);
    expect(marks.find((m) => m.op === 'fill' && m.style === OVERLAY_COLOURS.club)?.arcs[0]).toMatchObject({ x: 80, y: 60 });
  });
  it('fades the path by the opacity it is given, and draws nothing once it has faded out', () => {
    const half = recorder();
    drawClubPath(half.ctx, { lines: [before], head: [140, 80] }, view, 1920, 0.5);
    expect(half.marks.length).toBeGreaterThan(0);
    expect(Math.max(...half.marks.map((m) => m.alpha))).toBeLessThanOrEqual(0.5);
    const gone = recorder();
    drawClubPath(gone.ctx, { lines: [before], head: [140, 80] }, view, 1920, 0);
    expect(gone.marks).toEqual([]);
  });
  it('grows the white burst ring and fades it through its 0.4 s', () => {
    const ring = (progress: number) => {
      const { ctx, marks } = recorder();
      drawBurst(ctx, [200, 400], progress, view, 1920);
      expect(marks.length).toBe(1);
      expect(marks[0].style).toBe(OVERLAY_COLOURS.back);
      return marks[0];
    };
    expect(ring(0).arcs[0]).toMatchObject({ x: 110, y: 220 });
    expect(ring(0.5).arcs[0].r).toBeGreaterThan(ring(0).arcs[0].r);
    expect(ring(0.5).alpha).toBeLessThan(ring(0).alpha);
  });
  it('draws the launch line in the app’s red from the ball along its flight, with a dot on the ball now', () => {
    const { ctx, marks } = recorder();
    const flight: Pt[] = [
      [200, 400],
      [260, 300],
      [330, 190],
    ];
    drawLaunchLine(ctx, flight, view, 1920);
    expect(marks.length).toBeGreaterThan(0);
    expect(marks.every((m) => m.style === '#b42318')).toBe(true);
    expect(marks.find((m) => m.op === 'stroke' && m.alpha === 1)?.lines).toEqual([flight.map(on)]);
    expect(marks.find((m) => m.op === 'fill')?.arcs[0]).toMatchObject({ x: 175, y: 115 });
  });
  it('draws no launch line until the ball has been seen in the air', () => {
    const { ctx, marks } = recorder();
    drawLaunchLine(ctx, [[200, 400]], view, 1920);
    expect(marks).toEqual([]);
  });
  it('can draw the body heavier, for a small screen', () => {
    const points: Partial<Record<Joint2D, Pt>> = { left_shoulder: [0, 0], left_elbow: [0, 100] };
    const width = (weight: number) => {
      const { ctx, marks } = recorder();
      drawBody(ctx, points, 'left', view, 1920, weight);
      return Math.max(...marks.filter((m) => m.op === 'stroke' && m.style === OVERLAY_COLOURS.trail).map((m) => m.width));
    };
    expect(width(2)).toBeCloseTo(width(1) * 2, 6);
  });
});

describe('the report’s colours (spec 12: white lines and the accent club path)', () => {
  const view: View = { scale: 0.5, dx: 10, dy: 20 };
  const white = { lead: '#ffffff', trail: '#ffffff', back: '#ffffff' };
  it('draws every line and joint of the body in the colours it is given', () => {
    const { ctx, marks } = recorder();
    const points: Partial<Record<Joint2D, Pt>> = {
      left_shoulder: [0, 0],
      left_elbow: [0, 100],
      right_shoulder: [50, 0],
      right_elbow: [50, 100],
      left_hip: [0, 200],
      right_hip: [50, 200],
      left_ear: [10, -40],
      right_ear: [40, -40],
    };
    drawBody(ctx, points, 'left', view, 1920, 1, white);
    const coloured = marks.filter((m) => m.style !== OVERLAY_COLOURS.outline);
    expect(coloured.length).toBeGreaterThan(0);
    expect(coloured.every((m) => m.style === '#ffffff')).toBe(true);
    // Both arms were drawn, the lead one too: nothing fell back to orange or blue.
    expect(marks.some((m) => m.style === OVERLAY_COLOURS.lead || m.style === OVERLAY_COLOURS.trail)).toBe(false);
  });
  it('keeps lead in orange and trail in blue when no colours are given', () => {
    expect(bodySegments('left', white).every((s) => s.colour === '#ffffff')).toBe(true);
    expect(bodySegments('left').some((s) => s.colour === OVERLAY_COLOURS.lead)).toBe(true);
  });
  it('draws the club path and the clubhead in the colour it is given', () => {
    const { ctx, marks } = recorder();
    drawClubPath(
      ctx,
      {
        lines: [
          [
            [100, 100],
            [140, 80],
          ],
        ],
        head: [140, 80],
      },
      view,
      1920,
      1,
      1,
      '#f6e27a',
    );
    const drawn = marks.filter((m) => m.style !== OVERLAY_COLOURS.outline);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.every((m) => m.style === '#f6e27a')).toBe(true);
  });
});
