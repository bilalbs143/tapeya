import { useRef, useState } from 'react';

import {
  claimNextMidrollCue,
  defaultVodMidrollCuesSec,
  isVodPrerollOnCooldown,
  type VodAdBundle,
  type VodAdSlot,
  type VodPrerollFinishReason,
} from '../model/vodAd';

export type UseVodAdPlaybackArgs = {
  adsAllowed: boolean;
  ad: VodAdBundle | null | undefined;
  hasVideo: boolean;
  /** Mid-roll only for upload content (YouTube mid-roll is gated server-side / off client). */
  midrollEligible: boolean;
};

export type UseVodAdPlaybackResult = {
  playing: boolean;
  showingPreroll: boolean;
  showingMidroll: boolean;
  awaitingContinue: boolean;
  activeMidrollCue: number | null;
  playSession: number;
  preroll: VodAdSlot | null;
  overlay: VodAdSlot | null;
  midroll: VodAdSlot | null;
  startPlayback: () => void;
  finishPreroll: (reason?: VodPrerollFinishReason) => void;
  finishMidroll: (reason?: VodPrerollFinishReason) => void;
  onContentTimeUpdate: (currentTimeSec: number) => void;
  onContentDuration: (durationSec: number) => void;
};

/**
 * Shared VOD ad playback: preroll gate, continue-watching, mid-roll cues.
 * Used by highlight + drama detail — keep product-specific chrome outside.
 */
export function useVodAdPlayback({
  adsAllowed,
  ad,
  hasVideo,
  midrollEligible,
}: UseVodAdPlaybackArgs): UseVodAdPlaybackResult {
  const [playing, setPlaying] = useState(false);
  const [showingPreroll, setShowingPreroll] = useState(false);
  const [showingMidroll, setShowingMidroll] = useState(false);
  const [awaitingContinue, setAwaitingContinue] = useState(false);
  const [activeMidrollCue, setActiveMidrollCue] = useState<number | null>(null);
  const [playSession, setPlaySession] = useState(0);

  const preroll = adsAllowed ? (ad?.preroll ?? null) : null;
  const overlay = adsAllowed ? (ad?.overlay ?? null) : null;
  const midroll = adsAllowed && midrollEligible ? (ad?.midroll ?? null) : null;
  const serverCues = adsAllowed ? (ad?.midrollCuesSec ?? []) : [];
  const midrollCuesAuto = adsAllowed ? Boolean(ad?.midrollCuesAuto) : false;
  const midrollPolicy = adsAllowed ? (ad?.midrollPolicy ?? null) : null;

  const cuesRef = useRef<number[]>(serverCues);
  const firedCuesRef = useRef<Set<number>>(new Set());
  const durationFallbackAppliedRef = useRef(!midrollCuesAuto);
  const showingMidrollRef = useRef(false);

  function beginContentPlayback() {
    if (!hasVideo) return;
    setShowingPreroll(false);
    setAwaitingContinue(false);
    setShowingMidroll(false);
    setActiveMidrollCue(null);
    showingMidrollRef.current = false;
    firedCuesRef.current = new Set();
    cuesRef.current = serverCues;
    durationFallbackAppliedRef.current = !midrollCuesAuto;
    setPlaySession((n) => n + 1);
    setPlaying(true);
  }

  function startPlayback() {
    if (!hasVideo) return;
    if (awaitingContinue) {
      beginContentPlayback();
      return;
    }
    if (preroll && !isVodPrerollOnCooldown()) {
      setShowingPreroll(true);
      return;
    }
    beginContentPlayback();
  }

  function finishPreroll(reason: VodPrerollFinishReason = 'complete') {
    setShowingPreroll(false);
    // Skip is a user gesture — safe to autoplay content with sound on iOS.
    // Timer / ended / error finishes are not; offer Continue watching.
    if (reason === 'skip') {
      beginContentPlayback();
    } else {
      setAwaitingContinue(true);
    }
  }

  function finishMidroll(_reason: VodPrerollFinishReason = 'complete') {
    showingMidrollRef.current = false;
    setShowingMidroll(false);
    setActiveMidrollCue(null);
  }

  function onContentDuration(durationSec: number) {
    if (!midroll || !midrollCuesAuto || durationFallbackAppliedRef.current) return;
    if (cuesRef.current.length > 0) {
      durationFallbackAppliedRef.current = true;
      return;
    }
    const fallback = defaultVodMidrollCuesSec(durationSec, midrollPolicy ?? undefined);
    if (fallback.length === 0) return;
    cuesRef.current = fallback;
    durationFallbackAppliedRef.current = true;
  }

  function onContentTimeUpdate(currentTimeSec: number) {
    if (!midroll || !playing || showingPreroll || showingMidrollRef.current) return;
    const cue = claimNextMidrollCue(cuesRef.current, firedCuesRef.current, currentTimeSec);
    if (cue == null) return;
    showingMidrollRef.current = true;
    setActiveMidrollCue(cue);
    setShowingMidroll(true);
  }

  return {
    playing,
    showingPreroll,
    showingMidroll,
    awaitingContinue,
    activeMidrollCue,
    playSession,
    preroll,
    overlay,
    midroll,
    startPlayback,
    finishPreroll,
    finishMidroll,
    onContentTimeUpdate,
    onContentDuration,
  };
}
