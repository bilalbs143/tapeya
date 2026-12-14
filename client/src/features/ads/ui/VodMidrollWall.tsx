import type { VodAdSlot, VodPrerollFinishReason } from '../model/vodAd';
import { VodPrerollWall } from './VodPrerollWall';

type VodMidrollWallProps = {
  slot: VodAdSlot;
  onFinished: (reason: VodPrerollFinishReason) => void;
  className?: string | undefined;
};

/** Full-bleed mid-roll break — same wall as pre-roll, no preroll cooldown. */
export function VodMidrollWall({ slot, onFinished, className }: VodMidrollWallProps) {
  return (
    <VodPrerollWall slot={slot} onFinished={onFinished} className={className} recordPrerollCooldown={false} />
  );
}
