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

/**
 * The time between frames. spec 1 takes the median step, which ignores the odd dropped frame; the
 * steps near the median are then averaged, because WebM stores frame times in whole milliseconds:
 * a 30 fps clip steps 33, 34, 33 ms, the median alone gives 30.3 fps and every 33rd frame is read twice.
 */
export function typicalStep(times: number[]): number | null {
  const steps = times
    .slice(1)
    .map((t, i) => t - times[i])
    .filter((d) => d > 0)
    .sort((a, b) => a - b);
  if (!steps.length) return null;
  const median = steps[Math.floor(steps.length / 2)];
  const near = steps.filter((d) => Math.abs(d - median) <= median / 4);
  return near.reduce((sum, d) => sum + d, 0) / near.length;
}

/** spec 1: play up to 1 s and take the typical step between presented frames; else 30 fps. */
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
  const step = typicalStep(times);
  const fps = step ? 1 / step : FALLBACK_FPS;
  return fps >= 10 && fps <= 240 ? Math.round(fps * 100) / 100 : FALLBACK_FPS;
}

/**
 * Open a clip for frame-by-frame capture. Pass the frame rate when it is already known (a saved
 * analysis's), to skip the second of playback that measures it.
 */
export async function openVideoFrames(blob: Blob, knownFps?: number): Promise<VideoFrames> {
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
    // Taking the element out of the page doesn't stop it loading: it would go on asking for the
    // released URL (and keep a video decoder busy on a phone). Dropping the source and calling load() stops it.
    video.removeAttribute('src');
    video.load();
    video.remove();
    URL.revokeObjectURL(url);
  };
  try {
    await once(video, 'loadeddata');
    const fps = knownFps ?? (await measureFps(video));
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

/**
 * spec 5.5: the strike sound. RMS in 10 ms windows; the middle of the loudest window whose middle
 * lies between fromS and toS. A peak only counts when it is at least 3 times the typical window in
 * that range (ruling: the spec doesn't say; without it, a swing with no strike would still "find"
 * the loudest bit of hiss). Null when nothing stands out.
 */
export function rmsPeakTime(samples: Float32Array, sampleRate: number, fromS: number, toS: number, windowS = 0.01): number | null {
  const n = Math.round(windowS * sampleRate);
  if (n <= 0) return null;
  const windows: { t: number; rms: number }[] = [];
  for (let k = Math.max(0, Math.floor(fromS / windowS - 0.5)); ; k++) {
    const t = (k + 0.5) * windowS;
    const i0 = k * n;
    if (t > toS || i0 >= samples.length) break;
    if (t < fromS) continue;
    const i1 = Math.min(samples.length, i0 + n);
    let sum = 0;
    for (let i = i0; i < i1; i++) sum += samples[i] * samples[i];
    windows.push({ t, rms: Math.sqrt(sum / (i1 - i0)) });
  }
  if (windows.length === 0) return null;
  const peak = windows.reduce((a, b) => (b.rms > a.rms ? b : a));
  const typical = windows.map((w) => w.rms).sort((a, b) => a - b)[Math.floor(windows.length / 2)];
  return peak.rms > 0 && peak.rms >= 3 * typical ? peak.t : null;
}

/** spec 5.5: the clip's sound as one channel, or null when it has none the browser can read. */
export async function readAudio(blob: Blob): Promise<{ samples: Float32Array; sampleRate: number } | null> {
  const Offline =
    window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Offline) return null;
  try {
    // An offline context decodes without playing anything, so it needs no tap to start.
    const ctx = new Offline(1, 1, 44100);
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const samples = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < ch.length; i++) samples[i] += ch[i] / buf.numberOfChannels;
    }
    return { samples, sampleRate: buf.sampleRate };
  } catch {
    return null; // no sound track (like the test clip), or a format the browser can't decode
  }
}
