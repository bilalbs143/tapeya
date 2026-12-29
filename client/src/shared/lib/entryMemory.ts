/**
 * What a screen looked like, per history entry (`location.key`): scroll offset, open tab, current reel.
 * Back returns to the same key and finds it; opening the screen again gets a new key and starts fresh.
 * In memory only, like the cached lists it goes with.
 */
const entries = new Map<string, unknown>();

const idOf = (key: string, name: string) => `${key}:${name}`;

export function recallEntry<T>(key: string, name: string): T | undefined {
  return entries.get(idOf(key, name)) as T | undefined;
}

export function rememberEntry(key: string, name: string, value: unknown): void {
  entries.set(idOf(key, name), value);
}

/** Pull-to-refresh: every screen starts again from the top. */
export function forgetEntries(): void {
  entries.clear();
}
