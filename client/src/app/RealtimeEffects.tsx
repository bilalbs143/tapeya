import { useLiveHubChannel } from '@/features/live';
import { useReelProcessingChannel } from '@/features/reels';

/** Auth realtime subscriptions — mount once; RTK patches shared Home/live queries. */

export function RealtimeEffects() {
  useLiveHubChannel();
  useReelProcessingChannel();
  return null;
}
