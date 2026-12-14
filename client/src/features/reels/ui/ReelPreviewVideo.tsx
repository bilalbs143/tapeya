import { type RefObject, useState } from 'react';

import { cn } from '@/shared/lib/cn';
import { getPlatform } from '@/shared/platform/platform';

/**
 * The picked file, muted and looping. On Android it stays hidden until its first frame decodes:
 * before that, the WebView paints a full-size grey play glyph on a poster-less `<video>`.
 * Not on iOS: in Low Power Mode WebKit may never decode a frame before a tap, and hiding
 * the element would hide the play button that tap needs.
 * The caller keys this by URL, so each new file starts hidden again.
 */
export function ReelPreviewVideo({ src, videoRef }: { src: string; videoRef: RefObject<HTMLVideoElement | null> }) {
  const [hasFrame, setHasFrame] = useState(() => getPlatform() !== 'android');
  return (
    <video
      ref={videoRef}
      src={src}
      onLoadedData={() => setHasFrame(true)}
      className={cn('absolute inset-0 h-full w-full object-contain', !hasFrame && 'opacity-0')}
      muted
      loop
      playsInline
      autoPlay
      preload="auto"
    />
  );
}
