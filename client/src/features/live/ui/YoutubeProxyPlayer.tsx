import { useEffect, useRef, useState } from 'react';

import {
  type PlaybackSuppressMode,
  startYoutubeEmbedSuppressLoop,
  suppressYoutubeEmbed,
} from '@/shared/lib/playbackSuppress';
import { useKeepAwake } from '@/shared/native/useKeepAwake';
import { usesIosNativeYoutubePlayer } from '@/shared/native/youtubeStreamOverlay';

import { isYoutubeEmbedProxyUrl } from '../lib/playback';
import { useStreamVideoLoading } from '../lib/useStreamVideoLoading';
import { IosYoutubeOverlayPlayer } from './IosYoutubeOverlayPlayer';
import { StreamVideoLoading } from './StreamVideoLoading';
import { StreamVideoRetry } from './StreamVideoRetry';

type YoutubeProxyPlayerProps = {
  src: string;
  title: string;
  posterUrl?: string | null | undefined;
  /** Highlights / episode only. Live/watch omits → underlay, no YouTube taps. */
  controls?: boolean | undefined;
  /** Immersive Full on iOS → embed rotate/cover + immersiveFullscreen. */
  landscape?: boolean | undefined;
  /**
   * Cover the player under a mid-roll wall.
   * `mute` (default) — live watch. `pause` — VOD when mid-rolls exist.
   */
  suppressed?: boolean | undefined;
  suppressMode?: PlaybackSuppressMode | undefined;
};

/** YouTube player — iOS native overlay when available; else iframe. */
export function YoutubeProxyPlayer({
  src,
  title,
  posterUrl = null,
  controls = false,
  landscape = false,
  suppressed = false,
  suppressMode = 'mute',
}: YoutubeProxyPlayerProps) {
  const waitForPlaying = isYoutubeEmbedProxyUrl(src);
  const useNative = usesIosNativeYoutubePlayer() && waitForPlaying;

  if (useNative) {
    // iOS Cap overlay has no pauseVideo API — suppress is mute-only (URL mute=1 remount).
    // `suppressMode: 'pause'` is intentionally ignored here until native pause exists.
    return (
      <IosYoutubeOverlayPlayer
        src={src}
        posterUrl={posterUrl}
        interactive={Boolean(controls)}
        landscape={landscape}
        muted={suppressed}
      />
    );
  }

  return (
    <YoutubeIframePlayer
      src={src}
      title={title}
      posterUrl={posterUrl}
      waitForPlaying={waitForPlaying}
      allowTaps={Boolean(controls)}
      suppressed={suppressed}
      suppressMode={suppressMode}
    />
  );
}

function YoutubeIframePlayer({
  src,
  title,
  posterUrl,
  waitForPlaying,
  allowTaps,
  suppressed,
  suppressMode,
}: {
  src: string;
  title: string;
  posterUrl: string | null;
  waitForPlaying: boolean;
  allowTaps: boolean;
  suppressed: boolean;
  suppressMode: PlaybackSuppressMode;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [sessionKey, setSessionKey] = useState(0);
  const [failed, setFailed] = useState(false);
  const [isLoading, markReady] = useStreamVideoLoading(failed ? null : src, {
    waitForPlaying,
    sessionKey,
    onError: () => setFailed(true),
  });
  useKeepAwake(true);

  // Capture pre-break mute/paused via the suppress loop; restore that snapshot on cleanup.
  useEffect(() => {
    if (!suppressed) return undefined;
    return startYoutubeEmbedSuppressLoop(() => iframeRef.current, { mode: suppressMode });
  }, [suppressed, suppressMode, sessionKey]);

  const showCover = isLoading && !failed;
  const showTapHint = !waitForPlaying;

  return (
    <>
      <iframe
        ref={iframeRef}
        key={sessionKey}
        title={title}
        src={src}
        className={`absolute inset-0 h-full w-full border-0 ${showCover || failed ? 'invisible' : 'visible'} ${allowTaps ? '' : 'pointer-events-none'}`}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        onLoad={() => {
          if (!waitForPlaying) markReady();
          if (suppressed) suppressYoutubeEmbed(iframeRef.current, suppressMode);
        }}
      />
      <StreamVideoLoading
        visible={showCover}
        posterUrl={posterUrl}
        label={showTapHint ? 'Loading Video…' : undefined}
        hint={showTapHint ? 'Tap play on the video if it does not start automatically.' : undefined}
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
