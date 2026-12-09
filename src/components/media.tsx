import { useEffect, useState } from 'react';
import type { SwingClip } from '../domain/types';

export function useObjectUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function ClipThumb({ clip, className = '' }: { clip: SwingClip; className?: string }) {
  const url = useObjectUrl(clip.blob);
  if (!url) return <div className={`bg-stone-200 ${className}`} />;
  return clip.kind === 'video' ? (
    <video src={`${url}#t=0.1`} muted playsInline preload="metadata" className={`bg-black object-cover ${className}`} />
  ) : (
    <img src={url} alt="" className={`bg-black object-cover ${className}`} />
  );
}

export const CLUBS = ['Driver', '3-wood', '5-wood', 'Hybrid', '4-iron', '5-iron', '6-iron', '7-iron', '8-iron', '9-iron', 'Pitching wedge', 'Gap wedge', 'Sand wedge', 'Lob wedge', 'Putter'];

export const ANGLE_LABEL = { faceOn: 'Face-on', downTheLine: 'Down the line' } as const;
