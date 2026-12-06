import { useEffect, useRef, useState } from 'react';

import { type PlaybackSuppressMode, startHtmlVideoSuppress } from '@/shared/lib/playbackSuppress';

import { useStreamVideoLoading } from '../lib/useStreamVideoLoading';
import { StreamVideoLoading } from './StreamVideoLoading';
import { StreamVideoRetry } from './StreamVideoRetry';

type UploadVideoPlayerProps = {
  src: string;
  posterUrl?: string | null | undefined;
  className?: string | undefined;
  /**
   * Cover the player under a mid-roll wall.
   * Defaults to `pause` — upload clips are VOD (highlights / episode).
   */
  suppressed?: boolean | undefined;
  suppressMode?: PlaybackSuppressMode | undefined;
};

/** CMS upload video with the same connecting / retry chrome as stream players. */
export function UploadVideoPlayer({
  src,
  posterUrl = null,
  className,
  suppressed = false,
  suppressMode = 'pause',
}: UploadVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [sessionKey, setSessionKey] = useState(0);
  const [failed, setFailed] = useState(false);
  const [isLoading, markReady] = useStreamVideoLoading(failed ? null : src, { sessionKey });
  const showCover = isLoading && !failed;

  useEffect(() => {
    if (!suppressed) return undefined;
    return startHtmlVideoSuppress(() => videoRef.current, suppressMode);
  }, [suppressed, suppressMode, sessionKey]);

  return (
    <>
      {/* CMS uploads rarely ship captions. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        key={sessionKey}
        ref={videoRef}
        src={src}
        className={`${className ?? 'absolute inset-0 h-full w-full object-contain'} ${showCover || failed ? 'invisible' : 'visible'}`}
        controls={!suppressed}
        autoPlay
        playsInline
        onCanPlay={markReady}
        onPlaying={markReady}
        onError={() => setFailed(true)}
      />
      <StreamVideoLoading
        visible={showCover}
        posterUrl={posterUrl}
        label="Loading Video…"
        hint="This usually takes a few seconds."
      />
      <StreamVideoRetry
        visible={failed}
        onRetry={() => {
          setFailed(false);
          setSessionKey((k) => k + 1);
        }}
      />
    </>
  );
}
