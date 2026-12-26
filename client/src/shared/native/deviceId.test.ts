import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
const platform = vi.fn<() => 'web' | 'ios' | 'android'>(() => 'web');
const getId = vi.fn(async () => ({ identifier: 'android-id-123' }));
const secureGet = vi.fn(async (key: string) => store.get(key) ?? null);

vi.mock('@/shared/platform/platform', () => ({
  getPlatform: () => platform(),
}));

vi.mock('@capacitor/device', () => ({
  Device: { getId: () => getId() },
}));

vi.mock('./secureStorage', () => ({
  secureStorage: {
    get: (key: string) => secureGet(key),
    set: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  },
}));

const { DEVICE_ID_KEY, getDeviceId, resetDeviceIdForTests } = await import('./deviceId');

describe('getDeviceId', () => {
  beforeEach(() => {
    store.clear();
    resetDeviceIdForTests();
    getId.mockClear();
  });

  it('returns null on web', async () => {
    platform.mockReturnValue('web');
    expect(await getDeviceId()).toBeNull();
  });

  it('uses ANDROID_ID on android', async () => {
    platform.mockReturnValue('android');
    expect(await getDeviceId()).toBe('android-id-123');
    expect(store.size).toBe(0);
  });

  it('falls back to a stored id when ANDROID_ID is unavailable', async () => {
    platform.mockReturnValue('android');
    getId.mockRejectedValueOnce(new Error('nope'));
    const id = await getDeviceId();
    expect(id).toBeTruthy();
    expect(store.get(DEVICE_ID_KEY)).toBe(id);
  });

  it('generates and persists a keychain id on iOS, then reuses it', async () => {
    platform.mockReturnValue('ios');
    const first = await getDeviceId();
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    resetDeviceIdForTests();
    expect(await getDeviceId()).toBe(first);
    expect(getId).not.toHaveBeenCalled();
  });

  it('memoises within a process', async () => {
    platform.mockReturnValue('android');
    await Promise.all([getDeviceId(), getDeviceId(), getDeviceId()]);
    expect(getId).toHaveBeenCalledTimes(1);
  });

  it('retries after a failure instead of caching null', async () => {
    platform.mockReturnValue('ios');
    secureGet.mockRejectedValueOnce(new Error('keychain locked'));
    expect(await getDeviceId()).toBeNull();
    expect(await getDeviceId()).toMatch(/^[0-9a-f-]{36}$/);
  });
});
