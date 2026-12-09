import { evenFrameTimes, fitWithin } from './frameTimes';

export const FRAME_MAX_SIDE = 768;
export const DEFAULT_FRAME_COUNT = 8;

export interface Frame {
  time: number; // seconds (0 for photos)
  dataUrl: string; // image/jpeg data URL
}

function once(el: HTMLElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = () => {
      el.removeEventListener('error', bad);
      resolve();
    };
    const bad = () => {
      el.removeEventListener(event, ok);
      reject(new Error(`Could not read the ${el.tagName.toLowerCase()} file.`));
    };
    el.addEventListener(event, ok, { once: true });
    el.addEventListener('error', bad, { once: true });
  });
}

function drawToJpeg(source: CanvasImageSource, w: number, h: number): string {
  const size = fitWithin(w, h, FRAME_MAX_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not available.');
  ctx.drawImage(source, 0, 0, size.width, size.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** Grab frames from a video at the given times (seconds). */
export async function framesFromVideo(blob: Blob, times: number[]): Promise<Frame[]> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await once(video, 'loadeddata');
    const frames: Frame[] = [];
    for (const t of times) {
      video.currentTime = Math.min(Math.max(0, t), Math.max(0, video.duration - 0.01));
      await once(video, 'seeked');
      frames.push({ time: t, dataUrl: drawToJpeg(video, video.videoWidth, video.videoHeight) });
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function evenFramesFromVideo(blob: Blob, start: number, end: number, count = DEFAULT_FRAME_COUNT): Promise<Frame[]> {
  return framesFromVideo(blob, evenFrameTimes(start, end, count));
}

export async function frameFromPhoto(blob: Blob): Promise<Frame> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await once(img, 'load');
    return { time: 0, dataUrl: drawToJpeg(img, img.naturalWidth, img.naturalHeight) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Read a video's duration in seconds. */
export async function videoDuration(blob: Blob): Promise<number> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.src = url;
  try {
    await once(video, 'loadedmetadata');
    return Number.isFinite(video.duration) ? video.duration : 0;
  } finally {
    URL.revokeObjectURL(url);
  }
}
