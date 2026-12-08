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
  onTimeUpdate?: ((currentTimeSec: number) => void) | undefined;
  onDuration?: ((durationSec: number) => void) | undefined;
};

/** CMS upload video with the same connecting / retry chrome as stream players. */
export function UploadVideoPlayer({
  src,
  posterUrl = null,
  className,
  suppressed = false,
  suppressMode = 'pause',
  onTimeUpdate,
  onDuration,
}: UploadVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onDurationRef = useRef(onDuration);
  const [sessionKey, setSessionKey] = useState(0);
  const [failed, setFailed] = useState(false);
  const [isLoading, markReady] = useStreamVideoLoading(failed ? null : src, { sessionKey });
  const showCover = isLoading && !failed;

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
  }, [onTimeUpdate]);

  useEffect(() => {
    onDurationRef.current = onDuration;
  }, [onDuration]);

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
        onLoadedMetadata={(event) => {
          const duration = event.currentTarget.duration;
          if (Number.isFinite(duration) && duration > 0) {
            onDurationRef.current?.(duration);
          }
        }}
        onTimeUpdate={(event) => {
          onTimeUpdateRef.current?.(event.currentTarget.currentTime || 0);
        }}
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
