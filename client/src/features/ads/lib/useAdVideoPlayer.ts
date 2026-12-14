import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

import { AD_HLS_CONFIG } from './adHlsConfig';
import type { AdVideoPlayback } from './resolveAdVideoPlayback';

function canPlayNativeHls(video: HTMLVideoElement): boolean {
  return Boolean(video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('application/x-mpegURL'));
}

type UseAdVideoPlayerArgs = {
  url: string | null;
  mode: AdVideoPlayback['mode'] | null;
  /** Live prefers unmuted first; VOD typically starts muted. */
  preferUnmuted?: boolean | undefined;
};

export type UseAdVideoPlayerResult = {
  videoRef: RefObject<HTMLVideoElement | null>;
  hasStarted: boolean;
  failed: boolean;
  mutedByPolicy: boolean;
  mute: () => void;
  unmute: () => void;
  markStarted: () => void;
  setFailed: (failed: boolean) => void;
  /** Seek to start and play again (live break loop). */
  replay: () => void;
};

/**
 * Shared HLS / native HLS / progressive player for live break + VOD walls.
 * Effect deps are only url/mode — structurally new slot objects do not rebuild.
 */
export function useAdVideoPlayer({
  url,
  mode,
  preferUnmuted = false,
}: UseAdVideoPlayerArgs): UseAdVideoPlayerResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const isVideo = Boolean(url && mode);
  const sessionKey = `${mode ?? ''}:${url ?? ''}`;

  const [session, setSession] = useState(sessionKey);
  const [mutedByPolicy, setMutedByPolicy] = useState(isVideo);
  const [failed, setFailed] = useState(false);
  const [hasStarted, setHasStarted] = useState(!isVideo);

  // Reset UI flags when the playable identity changes (render-phase adjust for new session).
  if (session !== sessionKey) {
    setSession(sessionKey);
    const nextIsVideo = Boolean(url && mode);
    setMutedByPolicy(nextIsVideo);
    setFailed(false);
    setHasStarted(!nextIsVideo);
  }

  const destroyPlayer = useCallback(() => {
    hlsRef.current?.destroy();
    hlsRef.current = null;
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }, []);

  useEffect(() => {
    if (!url || !mode || failed) return undefined;

    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      const video = videoRef.current;
      if (!video) return;

      destroyPlayer();

      const tryPlay = () => {
        if (preferUnmuted) {
          video.muted = false;
          void video
            .play()
            .then(() => {
              if (!cancelled) setMutedByPolicy(false);
            })
            .catch(() => {
              video.muted = true;
              if (!cancelled) setMutedByPolicy(true);
              void video.play().catch(() => {
                if (!cancelled) setFailed(true);
              });
            });
          return;
        }

        video.muted = true;
        if (!cancelled) setMutedByPolicy(true);
        void video.play().catch(() => {
          if (!cancelled) setFailed(true);
        });
      };

      if (mode === 'progressive') {
        video.src = url;
        tryPlay();
        return;
      }

      if (canPlayNativeHls(video)) {
        video.src = url;
        tryPlay();
        return;
      }

      if (!Hls.isSupported()) {
        setFailed(true);
        return;
      }

      const hls = new Hls({ ...AD_HLS_CONFIG });
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => tryPlay());
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) setFailed(true);
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      destroyPlayer();
    };
  }, [destroyPlayer, failed, mode, preferUnmuted, url]);

  const markStarted = useCallback(() => {
    setHasStarted(true);
  }, []);

  const unmute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setMutedByPolicy(false);
    void video.play().catch(() => undefined);
  }, []);

  const mute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    setMutedByPolicy(true);
  }, []);

  const replay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    void video.play().catch(() => undefined);
  }, []);

  return { videoRef, hasStarted, failed, mutedByPolicy, mute, unmute, markStarted, setFailed, replay };
}
