import { useEffect } from 'react';

import { acquireRealtimeClient, isRealtimeConfigured, releaseRealtimeClient } from '@/shared/config/realtime';
import { selectAccessToken } from '@/shared/store/authSlice';
import { useAppDispatch, useAppSelector } from '@/shared/store/hooks';

import { liveApi } from '../api/liveApi';
import { toLiveAdTake } from '../model/liveAdTake';
import { liveStreamWireSchema, mergeLiveStreamPatch, toLiveStream } from '../model/schemas';

function patchLiveStreamCache(
  dispatch: ReturnType<typeof useAppDispatch>,
  streamId: number,
  patch: (previous: ReturnType<typeof toLiveStream> | undefined) => ReturnType<typeof toLiveStream> | undefined
) {
  dispatch(liveApi.util.updateQueryData('getLiveStream', { streamId, authed: true }, (draft) => patch(draft)));
  dispatch(liveApi.util.updateQueryData('getLiveStream', { streamId, authed: false }, (draft) => patch(draft)));
}

function applyActiveTake(
  dispatch: ReturnType<typeof useAppDispatch>,
  streamId: number,
  take: ReturnType<typeof toLiveAdTake>
) {
  patchLiveStreamCache(dispatch, streamId, (prev) =>
    prev ? { ...prev, activeTake: take, activeTakeKnown: true } : prev
  );
}

async function syncActiveTake(dispatch: ReturnType<typeof useAppDispatch>, streamId: number) {
  try {
    const take = await dispatch(
      liveApi.endpoints.getLiveActiveTake.initiate(streamId, { forceRefetch: true })
    ).unwrap();
    applyActiveTake(dispatch, streamId, take);
  } catch {
    /* ignore — watch poll / next event will catch up */
  }
}

/** Public `live-stream.{streamId}` — status + live ad take events + reconnect sync. */
export function useLiveStreamChannel(
  streamId: number | null,
  { enabled = true, syncTake = false }: { enabled?: boolean; syncTake?: boolean } = {}
) {
  const dispatch = useAppDispatch();
  const accessToken = useAppSelector(selectAccessToken);
  const configured = isRealtimeConfigured();

  useEffect(() => {
    if (!enabled || !streamId || !configured) return;

    const client = acquireRealtimeClient({ authToken: accessToken });
    if (!client) return;

    const channelName = `live-stream.${streamId}`;
    const channel = client.channel(channelName);

    channel.listen('.live-stream.status.updated', (raw) => {
      const event = raw as { stream?: unknown; match_stream?: unknown } | null;
      const payload = event?.stream ?? event?.match_stream ?? raw;
      const parsed = liveStreamWireSchema.safeParse(payload);
      if (!parsed.success) {
        dispatch(liveApi.util.invalidateTags([{ type: 'LiveStreams', id: streamId }]));
        return;
      }
      const stream = toLiveStream(parsed.data);
      patchLiveStreamCache(dispatch, streamId, (prev) => mergeLiveStreamPatch(prev, stream));
      dispatch(liveApi.util.invalidateTags([{ type: 'LiveStreams', id: 'LIST' }]));
    });

    channel.listen('.live-ad-take.started', (raw) => {
      const event = raw as { take?: unknown } | null;
      const take = toLiveAdTake(event?.take ?? raw);
      if (!take) return;
      applyActiveTake(dispatch, streamId, take);
    });

    channel.listen('.live-ad-take.ended', (raw) => {
      const event = raw as { take?: { id?: number } } | null;
      const endedId = event?.take?.id;
      patchLiveStreamCache(dispatch, streamId, (prev) => {
        if (!prev?.activeTake) return prev;
        if (endedId != null && prev.activeTake.id !== endedId) return prev;
        return { ...prev, activeTake: null, activeTakeKnown: true };
      });
    });

    const unsubConnection = syncTake
      ? client.onConnectionChange((status) => {
          if (status === 'connected') void syncActiveTake(dispatch, streamId);
        })
      : () => {};

    return () => {
      unsubConnection();
      client.leave(channelName);
      releaseRealtimeClient(client);
    };
  }, [accessToken, configured, dispatch, enabled, streamId, syncTake]);

  useEffect(() => {
    if (!enabled || !streamId || !syncTake) return undefined;

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void syncActiveTake(dispatch, streamId);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [dispatch, enabled, streamId, syncTake]);
}
