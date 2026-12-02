import { IconButton } from '@/shared/ui/IconButton';
import { ShareIcon } from '@/shared/ui/icons';

/** Share control for ScreenBar `action` on the public match page. */

export function FanShareButton({ onClick }: { onClick: () => void }) {
  return (
    <IconButton
      label="Share"
      variant="outline"
      round={false}
      size="sm"
      onClick={onClick}
      className="h-8 w-8 rounded-icon"
    >
      <ShareIcon size="2xs" className="text-muted" />
    </IconButton>
  );
}
