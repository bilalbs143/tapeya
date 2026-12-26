import { useGetAwardsHubQuery } from '../api/awardsApi';
import { awardsRoutes } from '../routes';
import { onlyActiveShow } from './hubGroups';

/**
 * Where a Fan Awards shortcut leads: straight to the show when exactly one is active, else the hub. Also the
 * hub while loading or after an error, so the shortcut always works.
 */
export function useAwardsEntryPath({ skip = false }: { skip?: boolean } = {}): string {
  // Shows come and go while the app stays open: look again when the shortcut is back on screen.
  const { data } = useGetAwardsHubQuery(undefined, { skip, refetchOnMountOrArgChange: 60 });
  const show = data ? onlyActiveShow(data.current) : null;
  return show ? awardsRoutes.show(show.slug) : awardsRoutes.hub();
}
