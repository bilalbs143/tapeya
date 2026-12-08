import type { VodAdSlot, VodPrerollFinishReason } from '../model/vodAd';
import { VodPrerollWall } from './VodPrerollWall';

type VodMidrollWallProps = {
  slot: VodAdSlot;
  onFinished: (reason: VodPrerollFinishReason) => void;
  className?: string | undefined;
  /** Cue second (or index) so each mid-roll airing records its own impression/view. */
  metricOccurrence: number;
};

/** Full-bleed mid-roll break — same wall as pre-roll, no preroll cooldown. */
export function VodMidrollWall({ slot, onFinished, className, metricOccurrence }: VodMidrollWallProps) {
  return (
    <VodPrerollWall
      slot={slot}
      onFinished={onFinished}
      className={className}
      recordPrerollCooldown={false}
      metricOccurrence={metricOccurrence}
    />
  );
}
