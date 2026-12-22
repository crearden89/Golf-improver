/**
 * Deep analysis on the phone (spec "Pipeline" and "User flow" 2): find the swing, track the body,
 * measure, compare with the pros. Steps 1–3 and 5 need no internet. Marking the club (4) and
 * writing the coaching (6) call Claude; until those steps run they are saved as pending.
 *
 * Only one full-size frame is held at a time (spec 1): each is captured, tracked and read for the
 * few pixels the later steps need, then dropped. The tap prompt, the upright frame and the ball
 * flight capture their frames again when they're needed.
 */
import type { DeepAnalysis, DeepSwing, Handedness, StageId, SwingClip } from '../../domain/types';
import { MeasureError, NO_SWING, findSwingWindows, type CoarseSample, type Pt, type SwingWindow } from '../../domain/deepMetrics';
import { ReviewError } from '../reviewMeta';
import { createPoseSource, type PoseFrame, type PoseSource } from './pose';
import { openVideoFrames, readAudio, type VideoFrames } from './video';
import { blockMatch, grassLine, greyPatch, matPatchBox, type Box, type ImageLike, type Patch } from './camera';
import { ballAtTap, colourTest, findFlightPoint, pickAddressBall, trackBall, type ColourTest } from './ball';
import { fallbackMatBox, golferBox, keepMeasured, measureWindow, tapFrame, type ClipFacts, type FrameCapture, type WindowCapture } from './assemble';
import { finishPending, markClub, writeCoach, type ClubFound } from './claudeSteps';
import type { CoachWritten } from './coachWriter';

/**
 * Raised whenever a step changes what it finds or writes, so older results can be told apart.
 * 2 (22/12/2026): the club line comes from more and sharper stills, and Claude sees the key moments
 * when it writes the coaching. The measuring didn't change.
 */
export const PIPELINE_VERSION = 2;

/** spec "User flow" 2: the steps, with the plain names the golfer sees. */
export const STEPS = [
  { id: 'find', label: 'Finding the swing', claude: false },
  { id: 'track', label: 'Tracking your body', claude: false },
  { id: 'measure', label: 'Measuring', claude: false },
  { id: 'club', label: 'Marking the club (Claude)', claude: true },
  { id: 'compare', label: 'Comparing with pros', claude: false },
  { id: 'write', label: 'Writing your report (Claude)', claude: true },
] as const;
export type StepId = (typeof STEPS)[number]['id'];

export interface RunProgress {
  step: StepId;
  /** Frames done so far in this step, and how many there are (spec "Cost and time": a frame counter). */
  done?: number;
  total?: number;
  /** Claude steps passed over and saved as pending (spec "User flow" 2: Finish when online). */
  skipped?: StepId[];
}

/** The address frame, for the golfer to tap the ball on (spec 7). */
export interface BallPrompt {
  imageUrl: string;
  width: number;
  height: number;
}

export interface RunInput {
  clip: SwingClip & { id: number };
  heightCm: number;
  handedness: Handedness;
  /** The golfer's stage, for the coaching's words (spec 10). */
  stage: StageId;
  /** The Claude key from Settings, or null: the Claude steps then wait for Finish when online. */
  apiKey: string | null;
  signal: AbortSignal;
  onProgress(p: RunProgress): void;
  /** spec 7: the ball wasn't found at address; the tap in frame pixels, or null when the golfer skips. */
  askForBall(prompt: BallPrompt): Promise<Pt | null>;
}

const VIDEO_UNREADABLE = 'We couldn’t read this video on this phone. Try filming it again.';

const mid = (a: Pt | undefined, b: Pt | undefined): Pt | null => (a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : null);
const round1 = (p: Pt): Pt => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];

function pixels(canvas: HTMLCanvasElement): ImageLike {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas not available.');
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** spec "Cost and time": keep the screen awake where the browser allows it. */
async function keepAwake(): Promise<WakeLockSentinel | null> {
  try {
    return 'wakeLock' in navigator ? await navigator.wakeLock.request('screen') : null;
  } catch {
    return null; // not allowed (low battery, not visible): the run still works
  }
}

/** spec "User flow" 2: Finish when online, for an analysis saved with Claude steps pending. */
export interface FinishInput {
  analysis: DeepAnalysis;
  clip: SwingClip & { id: number };
  stage: StageId;
  apiKey: string | null;
  signal: AbortSignal;
  onProgress(p: RunProgress): void;
}

export async function finishDeepAnalysis(input: FinishInput): Promise<DeepAnalysis> {
  const awake = await keepAwake();
  // Opened when a step first needs a still. The saved frame rate keeps the frame numbers the same as the first run's.
  const opened: { video: VideoFrames | null } = { video: null };
  try {
    const work = claudeWork({
      clip: input.clip,
      handedness: input.analysis.inputs.handedness,
      stage: input.stage,
      signal: input.signal,
      onProgress: input.onProgress,
      video: async () => {
        if (!opened.video) {
          try {
            opened.video = await openVideoFrames(input.clip.blob, input.analysis.inputs.fps);
          } catch {
            throw new ReviewError(VIDEO_UNREADABLE);
          }
        }
        return opened.video;
      },
    });
    return await finishPending({ analysis: input.analysis, apiKey: input.apiKey, online: navigator.onLine, version: PIPELINE_VERSION, ...work });
  } finally {
    opened.video?.close();
    void awake?.release().catch(() => {});
  }
}

/**
 * The two Claude steps' work (spec 8 and 10), shared by the first run and Finish when online. The
 * Claude code loads only when a step runs, like the AI coach review. Claude gets stills of the best
 * swing and its numbers in words, never the video.
 */
function claudeWork(o: {
  clip: SwingClip;
  handedness: Handedness;
  stage: StageId;
  signal: AbortSignal;
  onProgress(p: RunProgress): void;
  video(): Promise<VideoFrames>;
}): { locate(swing: DeepSwing, apiKey: string): Promise<ClubFound>; write(swing: DeepSwing, apiKey: string): Promise<CoachWritten> } {
  return {
    locate: async (swing, apiKey) => {
      o.onProgress({ step: 'club' });
      const video = await o.video();
      const { locateClub } = await import('./clubLocator');
      return locateClub({
        apiKey,
        video,
        swing,
        handedness: o.handedness,
        signal: o.signal,
        onFrame: (done, total) => o.onProgress({ step: 'club', done, total }),
        onSend: () => o.onProgress({ step: 'club' }),
      });
    },
    write: async (swing, apiKey) => {
      o.onProgress({ step: 'write' });
      const { coachInput, drawKeyStills, writeCoaching } = await import('./coachWriter');
      const stills = await drawKeyStills(() => o.video(), swing, o.signal);
      return writeCoaching({ apiKey, input: coachInput(swing, o.clip, { handedness: o.handedness, stage: o.stage }), checks: swing.checks, stills, signal: o.signal });
    },
  };
}

/** Run Deep analysis on a clip. Throws ReviewError with words the golfer can act on, or an AbortError on Cancel. */
export async function runDeepAnalysis(input: RunInput): Promise<DeepAnalysis> {
  const { clip, signal, onProgress } = input;
  const stopIfCancelled = () => {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
  };
  const awake = await keepAwake();
  let video: VideoFrames | null = null;
  let pose: PoseSource | null = null;
  try {
    onProgress({ step: 'find' });
    try {
      video = await openVideoFrames(clip.blob);
    } catch {
      throw new ReviewError(VIDEO_UNREADABLE);
    }
    try {
      pose = await createPoseSource();
    } catch {
      throw new ReviewError('Body tracking couldn’t start on this phone. Close the app, open it again and retry.');
    }
    const v = video;
    const tracker = pose;
    const { fps, width: W, height: H, frameCount } = v;
    const facts: ClipFacts = { fps, frameWidth: W, frameHeight: H, handedness: input.handedness, heightCm: input.heightCm };

    // Tracked frames are kept (landmarks only), so the fine pass reuses the coarse pass's every third frame.
    const poses = new Map<number, PoseFrame | null>();
    const poseAt = async (f: number, canvas: HTMLCanvasElement) => {
      if (!poses.has(f)) poses.set(f, await tracker.detect(canvas, f / fps));
      return poses.get(f) ?? null;
    };

    // 1. Finding the swing (spec 2): every third frame of the whole clip.
    const coarse: CoarseSample[] = [];
    const coarseFrames = Array.from({ length: Math.ceil(frameCount / 3) }, (_, k) => k * 3);
    for (const [k, f] of coarseFrames.entries()) {
      stopIfCancelled();
      const p = await poseAt(f, await v.frame(f));
      coarse.push({ frame: f, hands: mid(p?.points.left_wrist, p?.points.right_wrist), shoulders: mid(p?.points.left_shoulder, p?.points.right_shoulder) });
      onProgress({ step: 'find', done: k + 1, total: coarseFrames.length });
    }
    const windows = findSwingWindows(coarse, fps, H, frameCount);
    if (windows.length === 0) throw new ReviewError(NO_SWING);

    // 2. Tracking your body (spec 3, 4 and 7): every frame of each swing window.
    const total = windows.reduce((s, w) => s + w.endFrame - w.startFrame + 1, 0);
    let done = 0;
    const tests = new Map<WindowCapture, ColourTest>();
    const captures: WindowCapture[] = [];
    for (const w of windows) {
      const { capture, test } = await captureWindow(w, async (f) => {
        stopIfCancelled();
        const canvas = await v.frame(f);
        const p = await poseAt(f, canvas);
        onProgress({ step: 'track', done: ++done, total });
        return { p, img: pixels(canvas) };
      });
      captures.push(capture);
      if (test) tests.set(capture, test);
    }

    // 3. Measuring (spec 4–7), one swing window at a time.
    onProgress({ step: 'measure' });
    const audio = await readAudio(clip.blob);
    const io = {
      audio,
      crownY: async (frame: number, headX: number) => tracker.silhouetteTopY(await v.frame(frame), frame / fps, headX),
    };
    const outcomes: (DeepSwing | MeasureError)[] = [];
    for (const capture of captures) {
      stopIfCancelled();
      try {
        if (!capture.frames.some((f) => f.ball)) {
          const test = await tapForBall(capture, facts, v, input, stopIfCancelled);
          if (test) tests.set(capture, test);
        }
        const swing = await measureWindow(capture, facts, io);
        const test = tests.get(capture);
        if (test) swing.ballFlight = await ballFlight(swing, v, test, stopIfCancelled);
        outcomes.push(swing);
      } catch (e) {
        if (e instanceof MeasureError) outcomes.push(e);
        else throw e;
      }
    }
    const measured = keepMeasured(outcomes);

    // 4. Marking the club (Claude, spec 8). With no key or no internet, or if Claude fails, the step
    // is saved as pending and the phone's results are kept (spec "User flow" 2).
    const work = claudeWork({ clip, handedness: input.handedness, stage: input.stage, signal, onProgress, video: async () => v });
    stopIfCancelled();
    const marked = await markClub({ swings: measured, apiKey: input.apiKey, online: navigator.onLine, locate: work.locate });
    // 5. Comparing with pros: each swing's nine checks were judged as it was measured (spec 7).
    onProgress({ step: 'compare', skipped: marked.club.status === 'done' ? [] : ['club'] });
    // 6. Writing your report (Claude, spec 10), for the best swing, checked before it's kept.
    const written = await writeCoach({ swings: marked.swings, apiKey: input.apiKey, online: navigator.onLine, write: work.write });
    return {
      clipId: clip.id,
      createdAt: new Date().toISOString(),
      pipelineVersion: PIPELINE_VERSION,
      inputs: { heightCm: input.heightCm, handedness: input.handedness, fps, frameSize: { width: W, height: H } },
      swings: marked.swings,
      coaching: written.coaching,
      club: marked.club,
      coach: written.coach,
      costCents: Math.round((marked.costCents + written.costCents) * 10) / 10,
    };
  } catch (e) {
    if (e instanceof MeasureError) throw new ReviewError(e.message);
    throw e;
  } finally {
    pose?.close();
    video?.close();
    void awake?.release().catch(() => {});
  }
}

/**
 * The fine pass over one window: the pose, the grass line (tilt), the ball on the mat and the mat
 * patch's movement (shake), frame by frame (spec 3, 4 and 7).
 */
async function captureWindow(
  w: SwingWindow,
  read: (f: number) => Promise<{ p: PoseFrame | null; img: ImageLike }>,
): Promise<{ capture: WindowCapture; test: ColourTest | null }> {
  const frames: FrameCapture[] = [];
  let box: Box | null = null;
  let ball: Pt | null = null;
  let test: ColourTest | null = null;
  let colour: 'yellow' | 'white' | null = null;
  let patch: Patch | null = null;
  let shift: Pt = [0, 0];
  for (let f = w.startFrame; f <= w.endFrame; f++) {
    const { p, img } = await read(f);
    if (p) box = golferBox(p.points, img.width, img.height) ?? box;
    const line = grassLine(img, box);

    // spec 7: look for the ball until the hands go up, then follow it ±60 px.
    let seen: Pt | null = null;
    if (!ball && f < w.firstUpFrame) {
      const found = pickAddressBall(img, box);
      if (found) {
        ball = seen = found.pos;
        colour = found.colour;
        test = colourTest(found.colour);
      }
    } else if (ball && test) {
      seen = trackBall(img, ball, test);
      if (seen) ball = seen;
    }

    // spec 4: a patch of mat beside the ball (or low on the open side) to measure the shake by.
    let matShift: Pt | null = null;
    if (!patch && box) {
      patch = greyPatch(img, ball ? matPatchBox(ball, box, img.width, img.height) : fallbackMatBox(box, img.width, img.height));
      matShift = [0, 0];
    } else if (patch) {
      shift = blockMatch(patch, img, patch.box, shift);
      matShift = shift;
    }

    frames.push({ pose: p, grass: line && { slope: line.slope, intercept: line.intercept, rollRad: line.rollRad }, ball: seen, matShift });
  }
  return { capture: { window: w, frames, ballColour: colour }, test };
}

/**
 * spec 7: no ball at address, so ask the golfer to tap it on the address frame, then follow it from
 * there. Returns the colour test to find it in the air, or null when they skip or it isn't there.
 */
async function tapForBall(capture: WindowCapture, facts: ClipFacts, v: VideoFrames, input: RunInput, stopIfCancelled: () => void): Promise<ColourTest | null> {
  const at = tapFrame(capture, facts);
  const canvas = await v.frame(at);
  const tap = await input.askForBall({ imageUrl: canvas.toDataURL('image/jpeg', 0.85), width: canvas.width, height: canvas.height });
  stopIfCancelled();
  if (!tap) return null;
  const hit = ballAtTap(pixels(await v.frame(at)), tap);
  if (!hit) return null;
  const start = capture.window.startFrame;
  let ball = hit.pos;
  capture.frames[at - start].ball = hit.pos;
  for (let f = at + 1; f <= capture.window.endFrame; f++) {
    stopIfCancelled();
    const seen = trackBall(pixels(await v.frame(f)), ball, hit.test);
    capture.frames[f - start].ball = seen;
    if (seen) ball = seen;
  }
  capture.ballColour = 'tapped';
  return hit.test;
}

/** spec 7 (drawing only): the ball in the air in the 6 frames after it left the mat. */
async function ballFlight(swing: DeepSwing, v: VideoFrames, test: ColourTest, stopIfCancelled: () => void): Promise<DeepSwing['ballFlight']> {
  if (swing.impactSource !== 'ball') return [];
  const onMat = swing.ball.track[swing.keyFrames.impact - swing.window.startFrame];
  if (!onMat) return [];
  const found: DeepSwing['ballFlight'] = [];
  let prev: Pt | null = null;
  for (let f = swing.keyFrames.impact + 1; f <= Math.min(swing.keyFrames.impact + 6, v.frameCount - 1); f++) {
    stopIfCancelled();
    const pos = findFlightPoint(pixels(await v.frame(f)), onMat, prev, test);
    if (pos) {
      found.push({ frame: f, pos: round1(pos) });
      prev = pos;
    }
  }
  return found;
}
