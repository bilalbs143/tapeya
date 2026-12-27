import { useNavigate } from 'react-router-dom';

import { APP_PATHS } from '@/shared/config/paths';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';
import { ChevronLeftIcon, PlusIcon } from '@/shared/ui/icons';
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui/Tabs';

import { REEL_TAB_META, type ReelTab } from '../model/schemas';

type ReelsPageChromeProps = {
  desk: boolean;
  feedTab: ReelTab;
  onSelectTab: (tab: ReelTab) => void;
  /** Set on a profile's reels: a way back replaces the feed tabs. */
  onBack?: (() => void) | undefined;
};

/** Gradient tab strip + upload affordance over the player. */
export function ReelsPageChrome({ desk, feedTab, onSelectTab, onBack }: ReelsPageChromeProps) {
  const navigate = useNavigate();
  const className = cn(
    'pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/55 to-transparent',
    desk ? 'pt-3' : 'pt-[max(12px,env(safe-area-inset-top))]'
  );

  if (onBack) {
    return (
      <div className={className}>
        <div className="px-3 pb-3">
          <IconButton label="Back" variant="media" round onClick={onBack} className="pointer-events-auto">
            <ChevronLeftIcon size="md" />
          </IconButton>
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="pointer-events-auto flex items-center gap-2 px-4 pb-3">
        <Tabs value={feedTab} onValueChange={(v) => onSelectTab(v as ReelTab)} className="min-w-0 flex-1">
          <TabsList divider={false} className="justify-center-safe">
            {REEL_TAB_META.map((t) => (
              <TabsTrigger
                key={t.id}
                value={t.id}
                className="min-h-0 px-2 pb-1 text-white/55 hover:text-white data-[state=active]:border-white data-[state=active]:text-white"
              >
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <button
          type="button"
          aria-label="Upload a Reel"
          onClick={() => navigate(APP_PATHS.createReel)}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/14 text-white"
        >
          <PlusIcon size="sm" />
        </button>
      </div>
    </div>
  );
}
