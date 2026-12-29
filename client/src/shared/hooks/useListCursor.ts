import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { LIST_FRESH_S } from '@/shared/api/listCache';
import { recallEntry, rememberEntry } from '@/shared/lib/entryMemory';

const NAME = 'list';

/**
 * Cursor (or page number) for a merged RTK list. A new visit starts at page one, which replaces the cached pages.
 * Back carries on from `loadedCursor` (the last page in the cache), so the whole list is still there
 * to scroll back to.
 */
export function useListCursor<T extends string | number>(
  loadedCursor: T | undefined,
  { resume = false }: { resume?: boolean } = {}
) {
  const { key } = useLocation();
  const [resuming, setResuming] = useState(() => resume || recallEntry(key, NAME) === true);
  const [picked, setCursor] = useState<T | undefined>();

  useEffect(() => {
    rememberEntry(key, NAME, true);
  }, [key]);

  return {
    cursor: picked ?? (resuming ? loadedCursor : undefined),
    setCursor,
    /** Another tab: back to page one. */
    restart: () => {
      setResuming(false);
      setCursor(undefined);
    },
    /** Query option: a new visit reloads a list that is no longer fresh; Back never does. */
    refetchOnMountOrArgChange: resuming ? false : LIST_FRESH_S,
  };
}
