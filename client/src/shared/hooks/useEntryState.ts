import { type Dispatch, type SetStateAction, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { recallEntry, rememberEntry } from '@/shared/lib/entryMemory';

/** `useState` that Back brings back. `name` must be unique within the screen. */
export function useEntryState<T>(name: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const { key } = useLocation();
  const [value, setValue] = useState<T>(() => recallEntry<T>(key, name) ?? initial);

  useEffect(() => {
    rememberEntry(key, name, value);
  }, [key, name, value]);

  return [value, setValue];
}
