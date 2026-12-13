/**
 * Body tracking on the phone with MediaPipe's PoseLandmarker (spec 3). The engine and the model are
 * bundled under public/mediapipe/ and precached, so tracking works offline and never calls a CDN.
 */
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { JOINTS_2D, JOINTS_WORLD, type Joint2D, type JointWorld, type Pt, type Pt3 } from '../../domain/deepMetrics';

/** Where each joint we keep sits in MediaPipe's 33-point pose topology. */
const LANDMARK_INDEX: Record<Joint2D, number> = {
  nose: 0,
  left_ear: 7,
  right_ear: 8,
  left_shoulder: 11,
  right_shoulder: 12,
  left_elbow: 13,
  right_elbow: 14,
  left_wrist: 15,
  right_wrist: 16,
  left_hip: 23,
  right_hip: 24,
  left_knee: 25,
  right_knee: 26,
  left_ankle: 27,
  right_ankle: 28,
  left_heel: 29,
  right_heel: 30,
  left_foot_index: 31,
  right_foot_index: 32,
};

/** One tracked frame: 2D joints in frame pixels, and world joints in metres for the hip turn. */
export interface PoseFrame {
  points: Record<Joint2D, Pt>;
  world: Record<JointWorld, Pt3>;
}

export interface PoseSource {
  /** Track one frame on its own (spec 3: IMAGE mode). Null when no golfer is found. */
  detect(frame: HTMLCanvasElement, timeS: number): Promise<PoseFrame | null>;
  /**
   * spec 5.1a: the top of the golfer's head in frame pixels, from the segmentation mask, for the
   * upright frame only. headX is the ear midpoint's x.
   */
  silhouetteTopY(frame: HTMLCanvasElement, timeS: number, headX: number): Promise<number | null>;
  close(): void;
}

/**
 * The end-to-end test's stand-in for MediaPipe: its test clip is a colour-bar pattern with no person
 * in it. Playwright sets this before the app loads; normal use never does, so it is inert.
 */
interface PoseStub {
  detect(timeS: number, width: number, height: number): PoseFrame | null;
  silhouetteTopY?(timeS: number, width: number, height: number, headX: number): number | null;
}
declare global {
  interface Window {
    __circledPoseStub?: PoseStub;
  }
}

const ASSETS = `${import.meta.env.BASE_URL}mediapipe`;

/**
 * spec 5.1a: the crown is the first mask row (value over 0.5) in the columns within ±60 px (at 1920
 * px tall) of the head, as the session's calib.py did, so a hand or club beside the head can't
 * count as the top of it. Returns frame pixels; null when those columns are empty.
 */
export function maskTopRow(mask: Float32Array, maskW: number, maskH: number, frameW: number, frameH: number, headX: number): number | null {
  const half = (60 * frameH) / 1920;
  const x0 = Math.max(0, Math.floor(((headX - half) * maskW) / frameW));
  const x1 = Math.min(maskW - 1, Math.ceil(((headX + half) * maskW) / frameW));
  for (let y = 0; y < maskH; y++) for (let x = x0; x <= x1; x++) if (mask[y * maskW + x] > 0.5) return (y * frameH) / maskH;
  return null;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

export async function createPoseSource(): Promise<PoseSource> {
  const stub = window.__circledPoseStub;
  if (stub) {
    return {
      detect: async (f, t) => stub.detect(t, f.width, f.height),
      silhouetteTopY: async (f, t, headX) => stub.silhouetteTopY?.(t, f.width, f.height, headX) ?? null,
      close: () => {},
    };
  }

  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(`${ASSETS}/wasm`);
  const make = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${ASSETS}/pose_landmarker_full.task`, delegate },
      runningMode: 'IMAGE', // spec 3: each frame on its own; tracking mode lagged in the fast downswing
      numPoses: 1,
    });

  // spec 3: GPU delegate with a CPU fallback, both when it's created and if the GPU fails mid-run.
  let onCpu = false;
  let landmarker: PoseLandmarker;
  try {
    landmarker = await make('GPU');
  } catch {
    onCpu = true;
    landmarker = await make('CPU');
  }
  const detectRaw = async (frame: HTMLCanvasElement) => {
    try {
      return landmarker.detect(frame);
    } catch (e) {
      if (onCpu) throw e;
      landmarker.close();
      onCpu = true;
      landmarker = await make('CPU');
      return landmarker.detect(frame);
    }
  };

  return {
    async detect(frame) {
      const r = await detectRaw(frame);
      const lm = r.landmarks[0];
      const wl = r.worldLandmarks[0];
      if (!lm || !wl) return null;
      const points = Object.fromEntries(
        JOINTS_2D.map((j) => [j, [round1(lm[LANDMARK_INDEX[j]].x * frame.width), round1(lm[LANDMARK_INDEX[j]].y * frame.height)]]),
      ) as Record<Joint2D, Pt>;
      const world = Object.fromEntries(
        JOINTS_WORLD.map((j) => {
          const w = wl[LANDMARK_INDEX[j]];
          return [j, [w.x, w.y, w.z]];
        }),
      ) as Record<JointWorld, Pt3>;
      return { points, world };
    },

    async silhouetteTopY(frame, _timeS, headX) {
      await landmarker.setOptions({ outputSegmentationMasks: true });
      try {
        const r = await detectRaw(frame);
        const mask = r.segmentationMasks?.[0];
        if (!mask) return null;
        try {
          return maskTopRow(mask.getAsFloat32Array(), mask.width, mask.height, frame.width, frame.height, headX);
        } finally {
          mask.close();
        }
      } finally {
        await landmarker.setOptions({ outputSegmentationMasks: false });
      }
    },

    close() {
      landmarker.close();
    },
  };
}
