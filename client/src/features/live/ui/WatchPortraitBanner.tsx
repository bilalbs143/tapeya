import type { LiveAdTake } from '../model/liveAdTake';
import { LiveAdvertiseStrip } from './LiveAdvertiseStrip';
import { LiveBannerFrame } from './LiveBannerFrame';
import { LiveOverlayAd } from './LiveOverlayAd';

type WatchPortraitBannerProps = {
  /** Visible overlay take — null shows house Advertise (unless `reserveEmpty`). */
  take: LiveAdTake | null;
  onDismiss: (takeId: number) => void;
  showCount?: number | undefined;
  /**
   * Paid break is on air — keep the 70px slot so chat doesn’t jump, but don’t
   * compete with the sponsor by showing Advertise With Us.
   */
  reserveEmpty?: boolean | undefined;
};

/** Portrait strip above chat — paid creative, empty reserve during break, or advertise fallback. */
export function WatchPortraitBanner({
  take,
  onDismiss,
  showCount = 0,
  reserveEmpty = false,
}: WatchPortraitBannerProps) {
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

  if (reserveEmpty) {
    return (
      <div className="border-border-subtle bg-surface w-full border-b" aria-hidden>
        <LiveBannerFrame />
      </div>
    );
  }

  return <LiveAdvertiseStrip />;
}
