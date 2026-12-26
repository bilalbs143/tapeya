import { APP_PATHS } from '@/shared/config/paths';
import { AwardsIcon, QuickMatchIcon, TrophyIcon, VideoIcon } from '@/shared/ui/icons';

/** Home quick links — one row of four equal columns, no scroll; labels stay on one line. */
export const HOME_EXPLORE_TILES = [
  {
    label: 'Upcoming',
    name: 'Upcoming Tournaments',
    href: APP_PATHS.upcomingTournaments,
    icon: TrophyIcon,
  },
  {
    label: 'Quick Match',
    name: 'Quick Match',
    href: APP_PATHS.quickMatch,
    icon: QuickMatchIcon,
  },
  {
    label: 'Highlights',
    name: 'Highlights',
    href: APP_PATHS.highlights,
    icon: VideoIcon,
  },
  {
    label: 'Awards',
    name: 'Fan Awards',
    href: APP_PATHS.awards,
    icon: AwardsIcon,
  },
] as const;
