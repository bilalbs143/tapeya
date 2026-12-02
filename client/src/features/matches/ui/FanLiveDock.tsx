import { useNavigate } from 'react-router-dom';

import { liveRoutes } from '@/features/live';

import { shareLink } from '@/shared/native/share';
import { Button } from '@/shared/ui/Button';
import { PlayIcon, ShareIcon } from '@/shared/ui/icons';
import { toast } from '@/shared/ui/toast';

type FanLiveDockProps = {
  streamId: number | null;
  homeShort: string;
  awayShort: string;
  onOpenScorecard: () => void;
};

export function FanLiveDock({ streamId, homeShort, awayShort, onOpenScorecard }: FanLiveDockProps) {
  const navigate = useNavigate();
  const streamTo = streamId != null ? liveRoutes.broadcast(streamId) : liveRoutes.list();

  return (
    <div className="border-border-subtle bg-veil/95 flex shrink-0 items-center gap-2 border-t px-4 pt-3 pb-3 backdrop-blur-lg tab:hidden">
      <Button className="flex-1" size="lg" onClick={() => navigate(streamTo)}>
        <span className="inline-flex items-center gap-2">
          <PlayIcon size="xs" />
          Watch Stream
        </span>
      </Button>
      <Button variant="secondary" className="px-4 leading-normal" size="lg" onClick={onOpenScorecard}>
        Scorecard
      </Button>
      <Button
        variant="secondary"
        aria-label="Share"
        className="w-12 shrink-0 px-0"
        size="lg"
        onClick={() => {
          void (async () => {
            if (typeof window === 'undefined') return;
            const result = await shareLink({
              title: `${homeShort} vs ${awayShort} — Tapeya`,
              url: window.location.href,
            });
            if (result === 'copied') toast({ title: 'Link Copied', tone: 'success' });
          })();
        }}
      >
        <ShareIcon size="xs" />
      </Button>
    </div>
  );
}
