import { useEffect, useState, type RefObject } from 'react';

const FRAME = 1 / 30;
const RATES = [0.25, 0.5, 1];

/** Slow-motion and frame-step controls for one or more videos kept in step. */
export function VideoControls({ videos }: { videos: RefObject<HTMLVideoElement | null>[] }) {
  const [rate, setRate] = useState(0.25);
  const [playing, setPlaying] = useState(false);
  const els = () => videos.map((v) => v.current).filter((v): v is HTMLVideoElement => !!v);

  useEffect(() => {
    els().forEach((v) => (v.playbackRate = rate));
  });

  const toggle = () => {
    const list = els();
    if (playing) {
      list.forEach((v) => v.pause());
      setPlaying(false);
    } else {
      list.forEach((v) => {
        v.playbackRate = rate;
        if (v.ended) v.currentTime = 0;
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
      v.currentTime = 0;
    });
  };

  const base = 'min-h-12 whitespace-nowrap rounded-xl px-2 text-sm font-semibold';
  const btn = `${base} bg-stone-100 active:bg-stone-200`;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-2">
        <button type="button" className={btn} onClick={restart} aria-label="Back to start">
          ⏮
        </button>
        <button type="button" className={btn} onClick={() => step(-FRAME)} aria-label="Back one frame">
          −1 frame
        </button>
        <button type="button" className={btn} onClick={() => step(FRAME)} aria-label="Forward one frame">
          +1 frame
        </button>
        <button type="button" className={`${base} bg-fairway-800 text-white active:bg-fairway-900`} onClick={toggle}>
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Playback speed">
        {RATES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={rate === r}
            onClick={() => setRate(r)}
            className={`min-h-11 rounded-xl text-sm font-semibold ring-1 ${rate === r ? 'bg-fairway-800 text-white ring-fairway-800' : 'bg-white ring-stone-300'}`}
          >
            {r === 1 ? 'Normal' : r === 0.5 ? '½ speed' : '¼ speed'}
          </button>
        ))}
      </div>
    </div>
  );
}
