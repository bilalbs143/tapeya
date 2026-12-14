import { APP_PATHS } from '@/shared/config/paths';
import { BarChartIcon, QuickMatchIcon, TrophyIcon, VideoIcon } from '@/shared/ui/icons';

/** Home quick links — one row of four equal columns, no scroll; labels stay on one line. */
export const HOME_EXPLORE_TILES = [
  {
    label: 'Rankings',
    name: 'Rankings',
    href: APP_PATHS.ranking,
    icon: BarChartIcon,
  },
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
] as const;
