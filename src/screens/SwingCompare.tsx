import { useRef, type RefObject } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { SwingClip } from '../domain/types';
import { Card, Page, inputClass } from '../components/ui';
import { ANGLE_LABEL, useObjectUrl } from '../components/media';
import { VideoControls } from '../components/VideoControls';
import { fmtShort } from '../format';

export default function SwingCompare() {
  const [params, setParams] = useSearchParams();
  const clips = useLiveQuery(() => db.clips.orderBy('createdAt').reverse().filter((c) => c.kind === 'video').toArray(), []);
  const a = clips?.find((c) => c.id === Number(params.get('a'))) ?? clips?.[0];
  const b = clips?.find((c) => c.id === Number(params.get('b'))) ?? clips?.find((c) => c.id !== a?.id);
  const ra = useRef<HTMLVideoElement>(null);
  const rb = useRef<HTMLVideoElement>(null);
  if (!clips) return null;
  if (clips.length < 2) return <Page title="Compare">You need at least two swing videos to compare.</Page>;

  const set = (k: 'a' | 'b', v: string) => {
    const p = new URLSearchParams(params);
    p.set(k, v);
    if (a && !p.get('a')) p.set('a', String(a.id));
    if (b && !p.get('b')) p.set('b', String(b.id));
    setParams(p, { replace: true });
  };
  const sides = [
    { k: 'a' as const, c: a },
    { k: 'b' as const, c: b },
  ];
  const label = (c: SwingClip) => `${c.club} · ${fmtShort(c.createdAt).slice(0, 5)} · ${ANGLE_LABEL[c.angle]}`;

  return (
    <Page title="Compare swings">
      <Card tone="box" className="p-2!">
        {/* One picker per row: side by side, "club · date · angle" doesn't fit at the 16 px iOS needs. */}
        <div className="space-y-1.5">
          {sides.map(({ k, c }) => (
            <label key={k} className="flex items-center gap-2">
              <span className="caps w-12 shrink-0 text-[0.8rem] text-pencil">{k === 'a' ? 'Left' : 'Right'}</span>
              <select aria-label={k === 'a' ? 'Left video' : 'Right video'} className={`${inputClass} min-h-11 py-2`} value={c?.id} onChange={(e) => set(k, e.target.value)}>
                {clips.map((x) => (
                  <option key={x.id} value={x.id}>
                    {label(x)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {sides.map(({ k, c }) => (
            <div key={k}>{c && <ClipVideo clip={c} videoRef={k === 'a' ? ra : rb} />}</div>
          ))}
        </div>
        <div className="mt-2">
          <VideoControls videos={[ra, rb]} />
        </div>
        <p className="mt-2 text-sm text-pencil">Tip: step both to the same moment (e.g. the top of the backswing) and compare positions.</p>
      </Card>
    </Page>
  );
}

function ClipVideo({ clip, videoRef }: { clip: SwingClip; videoRef: RefObject<HTMLVideoElement | null> }) {
  const url = useObjectUrl(clip.blob);
  return <video ref={videoRef} src={url} playsInline muted preload="auto" className="aspect-[3/4] w-full rounded-[2px] bg-ink object-contain" />;
}
