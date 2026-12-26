import { useEffect } from 'react';

import { acquireRealtimeClient, isRealtimeConfigured, releaseRealtimeClient } from '@/shared/config/realtime';
import { selectAccessToken } from '@/shared/store/authSlice';
import { useAppDispatch, useAppSelector } from '@/shared/store/hooks';

import { awardsApi } from '../api/awardsApi';

export const AWARD_CATEGORY_REVEALED_EVENT = '.award.category.revealed';

/** Only the server's own channel shape is subscribed — never an arbitrary name from the wire. */
const CEREMONY_CHANNEL = /^awards\.show\.\d+$/;

/**
 * Ceremony reveals (design §6): public `awards.show.{id}`. On each reveal, refetch the show
 * document rather than patching from the payload — clients that miss an event get the same
 * winners on their next refetch, so one code path covers both.
 */
export function useAwardCeremonyChannel(channelName: string | null | undefined, slug: string) {
  const dispatch = useAppDispatch();
  const accessToken = useAppSelector(selectAccessToken);
  const configured = isRealtimeConfigured();

  useEffect(() => {
    if (!channelName || !slug || !configured || !CEREMONY_CHANNEL.test(channelName)) return;

    const client = acquireRealtimeClient({ authToken: accessToken });
    if (!client) return;

    const channel = client.channel(channelName);
    channel.listen(AWARD_CATEGORY_REVEALED_EVENT, () => {
      dispatch(awardsApi.util.invalidateTags([{ type: 'AwardShow', id: slug }]));
    });

    return () => {
      channel.stopListening(AWARD_CATEGORY_REVEALED_EVENT);
      client.leave(channelName);
      releaseRealtimeClient(client);
    };
  }, [accessToken, channelName, configured, dispatch, slug]);
}
