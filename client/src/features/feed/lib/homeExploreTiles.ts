import { APP_PATHS } from '@/shared/config/paths';
import { BarChartIcon, FilmIcon, QuickMatchIcon, TrophyIcon, VideoIcon } from '@/shared/ui/icons';

/** Home quick links — one row; labels are one line and shown in full (the row scrolls on narrow phones). */
export const HOME_EXPLORE_TILES = [
  {
    label: 'Entertainment',
    name: 'Entertainment',
    href: APP_PATHS.entertainment,
    icon: FilmIcon,
  },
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
