import { useEffect, useState, type RefObject } from 'react';
import { IconChevronLeft, IconChevronRight, IconRestart } from './icons';

const FRAME = 1 / 30;
const RATES = [0.25, 0.5, 1];

/**
 * Slow-motion and frame-step controls for one or more videos kept in step. startS is where "Back to
 * start" goes (the coach player starts at the swing, not the clip); frameS is one frame of the clip.
 */
export function VideoControls({ videos, startS = 0, frameS = FRAME }: { videos: RefObject<HTMLVideoElement | null>[]; startS?: number; frameS?: number }) {
  const [rate, setRate] = useState(0.25);
  const [playing, setPlaying] = useState(false);
  const els = () => videos.map((v) => v.current).filter((v): v is HTMLVideoElement => !!v);

  useEffect(() => {
    const list = els();
    list.forEach((v) => (v.playbackRate = rate));
    // A video also stops without this button: at its end, or when the coach player shows a moment.
    const onPause = () => setPlaying(list.some((v) => !v.paused));
    list.forEach((v) => v.addEventListener('pause', onPause));
    return () => list.forEach((v) => v.removeEventListener('pause', onPause));
  });

  const toggle = () => {
    const list = els();
    if (playing) {
      list.forEach((v) => v.pause());
      setPlaying(false);
    } else {
      list.forEach((v) => {
        v.playbackRate = rate;
        if (v.ended) v.currentTime = startS;
        void v.play();
      });
      setPlaying(true);
    }
  };
  const step = (d: number) => {
    setPlaying(false);
    els().forEach((v) => {
      v.pause();
      v.currentTime = Math.min(Math.max(0, v.currentTime + d), v.duration || 0);
    });
  };
  const restart = () => {
    setPlaying(false);
    els().forEach((v) => {
      v.pause();
      v.currentTime = startS;
    });
  };

  const base =
    'inline-flex min-h-12 items-center justify-center gap-1 whitespace-nowrap rounded-[4px] border-[1.5px] px-1.5 font-display text-base font-semibold uppercase tracking-wide';
  const btn = `${base} border-ink bg-paper-light/70 text-ink active:bg-paper-deep`;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[3rem_1fr_1fr_1.3fr] gap-1.5">
        <button type="button" className={btn} onClick={restart} aria-label="Back to start">
          <IconRestart className="text-2xl" />
        </button>
        <button type="button" className={btn} onClick={() => step(-frameS)} aria-label="Back one frame">
          <IconChevronLeft className="text-lg" /> Frame
        </button>
        <button type="button" className={btn} onClick={() => step(frameS)} aria-label="Forward one frame">
          Frame <IconChevronRight className="text-lg" />
        </button>
        <button type="button" className={`${base} border-course bg-course text-paper active:bg-course-dark`} onClick={toggle}>
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Playback speed">
        {RATES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={rate === r}
            onClick={() => setRate(r)}
            className={`${base} min-h-11 ${rate === r ? 'border-ink bg-ink text-paper' : 'border-rule-strong bg-paper-light/60 text-ink active:bg-paper-deep'}`}
          >
            {r === 1 ? 'Normal' : r === 0.5 ? '½ speed' : '¼ speed'}
          </button>
        ))}
      </div>
    </div>
  );
}
