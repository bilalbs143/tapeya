import { useEffect } from 'react';
import { z } from 'zod';

import { acquireRealtimeClient, isRealtimeConfigured, releaseRealtimeClient } from '@/shared/config/realtime';
import { selectAccessToken, selectUserId } from '@/shared/store/authSlice';
import { useAppDispatch, useAppSelector } from '@/shared/store/hooks';
import type { AppDispatch } from '@/shared/store/store';

import { reelsApi } from '../api/reelsApi';
import { type Reel, REEL_TABS } from '../model/schemas';

/** `PostProcessingUpdated` on the owner's private channel (poster stored, HLS rung ready, ladder done). */
const EVENT = '.reel.processing.updated';

const reelProcessingWireSchema = z.object({
  post_id: z.number(),
  status: z.string().nullable().optional(),
  playback: z
    .object({
      poster_url: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export type ReelProcessingUpdate = {
  id: number;
  status: string | null;
  posterUrl: string | null;
};

export function parseReelProcessingUpdate(raw: unknown): ReelProcessingUpdate | null {
  const parsed = reelProcessingWireSchema.safeParse(raw);
  if (!parsed.success) return null;
  return {
    id: parsed.data.post_id,
    status: parsed.data.status?.trim() || null,
    posterUrl: parsed.data.playback?.poster_url?.trim() || null,
  };
}

/**
 * Poster + status only. Playback URLs in the event are ignored on purpose: swapping `src` under a
 * playing reel re-attaches and rebuffers. The owner keeps the original (kept ≥48h server-side);
 * the next natural load picks up HLS.
 */
function applyUpdate(reel: Reel, update: ReelProcessingUpdate): void {
  if (update.posterUrl) reel.posterUrl = update.posterUrl;
  if (update.status) reel.status = update.status;
}

/** Patch every cached copy of the reel (detail, feed tabs, the owner's grid). Missing caches no-op. */
export function patchReelProcessing(dispatch: AppDispatch, update: ReelProcessingUpdate, ownerId: number): void {
  dispatch(
    reelsApi.util.updateQueryData('getReel', update.id, (draft) => {
      applyUpdate(draft, update);
    })
  );
  const patchPage = (draft: { items: Reel[] }) => {
    const hit = draft.items.find((r) => r.id === update.id);
    if (hit) applyUpdate(hit, update);
  };
  for (const tab of REEL_TABS) {
    dispatch(reelsApi.util.updateQueryData('getReels', { tab }, patchPage));
  }
  dispatch(reelsApi.util.updateQueryData('getUserReels', { userId: ownerId }, patchPage));
}

/** Signed-in only: the server poster (and ready status) lands in cache as soon as it exists. */
export function useReelProcessingChannel() {
  const dispatch = useAppDispatch();
  const accessToken = useAppSelector(selectAccessToken);
  const userId = useAppSelector(selectUserId);
  const configured = isRealtimeConfigured();

  useEffect(() => {
    if (!accessToken || userId == null || !configured) return;

    const client = acquireRealtimeClient({ authToken: accessToken });
    if (!client) return;

    // Shared user channel — stop only our listener (never leave; other features may listen too).
    const channel = client.private(`App.Models.User.${userId}`);
    channel.listen(EVENT, (raw) => {
      const update = parseReelProcessingUpdate(raw);
      if (update) patchReelProcessing(dispatch, update, userId);
    });

    return () => {
      channel.stopListening(EVENT);
      releaseRealtimeClient(client);
    };
  }, [accessToken, configured, dispatch, userId]);
}
