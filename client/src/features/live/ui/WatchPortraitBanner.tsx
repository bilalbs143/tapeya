import type { LiveAdTake } from '../model/liveAdTake';
import { LiveAdvertiseStrip } from './LiveAdvertiseStrip';
import { LiveOverlayAd } from './LiveOverlayAd';

type WatchPortraitBannerProps = {
  /** Visible overlay take — null shows house Advertise (including during a live break). */
  take: LiveAdTake | null;
  onDismiss: (takeId: number) => void;
  showCount?: number | undefined;
};

/** Portrait strip above chat — paid overlay creative, or Advertise With Us fallback. */
export function WatchPortraitBanner({ take, onDismiss, showCount = 0 }: WatchPortraitBannerProps) {
  if (take) {
    return (
      <LiveOverlayAd
        key={`${take.id}:${showCount}`}
        take={take}
        onDismiss={onDismiss}
        layout="strip"
        showCount={showCount}
      />
    );
  }

  return <LiveAdvertiseStrip />;
}
