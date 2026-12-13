/**
 * Reading a swing clip one frame at a time (spec 1) and finding the strike sound (spec 5.5).
 * Only one full-size frame is ever held: iPhone Safari reloads the page if hundreds of 1080 × 1920
 * canvases pile up.
 */

/** spec 1: frames are captured at full resolution, capped at 1920 px on the long side. */
export const MAX_LONG_SIDE_PX = 1920;
/** spec 1: used when the browser can't measure the frame rate. */
export const FALLBACK_FPS = 30;

export interface VideoFrames {
  fps: number;
  frameCount: number;
  /** Size of the captured frames: the video's own, capped at 1920 px on the long side. */
  width: number;
  height: number;
  /** Draw frame i onto the one shared canvas and return it. */
  frame(i: number): Promise<HTMLCanvasElement>;
  close(): void;
}

function once(el: HTMLMediaElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = () => {
      el.removeEventListener('error', bad);
      resolve();
    };
    const bad = () => {
      el.removeEventListener(event, ok);
      reject(new Error('Could not read the video file.'));
    };
    el.addEventListener(event, ok, { once: true });
    el.addEventListener('error', bad, { once: true });
  });
}

/** Wait for the next presented frame, or give up after a moment (some browsers skip the callback). */
function nextFrame(video: HTMLVideoElement, timeoutMs: number): Promise<number | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    video.requestVideoFrameCallback((_now, meta) => {
      clearTimeout(timer);
      resolve(meta.mediaTime);
    });
  });
}

/** The middle value, which ignores the odd dropped frame. */
export function medianStep(times: number[]): number | null {
  const steps = times
    .slice(1)
    .map((t, i) => t - times[i])
    .filter((d) => d > 0)
    .sort((a, b) => a - b);
  return steps.length ? steps[Math.floor(steps.length / 2)] : null;
}

/** spec 1: play up to 1 s and take the median step between presented frames; else 30 fps. */
async function measureFps(video: HTMLVideoElement): Promise<number> {
  if (!('requestVideoFrameCallback' in video)) return FALLBACK_FPS;
  const times: number[] = [];
  try {
    await video.play();
    const until = performance.now() + 1000;
    while (performance.now() < until && times.length < 24) {
      const t = await nextFrame(video, 250);
      if (t === null) break;
      times.push(t);
    }
  } catch {
    // Playback refused: fall back below.
  } finally {
    video.pause();
  }
  const step = medianStep(times);
  const fps = step ? 1 / step : FALLBACK_FPS;
  return fps >= 10 && fps <= 240 ? Math.round(fps * 100) / 100 : FALLBACK_FPS;
}

export async function openVideoFrames(blob: Blob): Promise<VideoFrames> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  // In the page but invisible: some browsers only present (and call back on) frames of attached videos.
  video.setAttribute('aria-hidden', 'true');
  video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  video.src = url;
  document.body.appendChild(video);
  const close = () => {
    video.pause();
    video.remove();
    URL.revokeObjectURL(url);
  };
  try {
    await once(video, 'loadeddata');
    const fps = await measureFps(video);
    const scale = Math.min(1, MAX_LONG_SIDE_PX / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas not available.');
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    return {
      fps,
      frameCount: Math.max(0, Math.floor(duration * fps)),
      width: canvas.width,
      height: canvas.height,
      async frame(i) {
        // spec 1: seek to the middle of the frame so rounding never lands on its neighbour.
        const t = Math.min((i + 0.5) / fps, Math.max(0, duration - 0.001));
        if (Math.abs(video.currentTime - t) > 1e-6) {
          const presented = 'requestVideoFrameCallback' in video ? nextFrame(video, 500) : null;
          video.currentTime = t;
          await once(video, 'seeked');
          if (presented) await presented;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        return canvas;
      },
      close,
    };
  } catch (e) {
    close();
    throw e;
  }
}
