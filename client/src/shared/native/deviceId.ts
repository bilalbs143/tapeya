import { Device } from '@capacitor/device';

import { env } from '@/shared/config/env';
import { getPlatform } from '@/shared/platform/platform';

import { secureStorage } from './secureStorage';

/** Keychain / Keystore key for the generated install id (iOS, and Android fallback). */
export const DEVICE_ID_KEY = 'device.id';

let pending: Promise<string | null> | null = null;

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for old WebViews: RFC4122-shaped from getRandomValues.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function storedOrNewId(): Promise<string> {
  const existing = await secureStorage.get(DEVICE_ID_KEY);
  if (existing) return existing;
  const id = randomId();
  await secureStorage.set(DEVICE_ID_KEY, id);
  return id;
}

async function resolveDeviceId(): Promise<string | null> {
  const platform = getPlatform();
  if (platform === 'web') return import.meta.env.DEV ? (env.VITE_DEV_DEVICE_ID ?? null) : null;

  if (platform === 'android') {
    // ANDROID_ID: stable per signing key + user (Android 8+), survives reinstall.
    try {
      const { identifier } = await Device.getId();
      if (identifier) return identifier;
    } catch {
      /* fall through to stored id */
    }
  }

  // iOS: Keychain UUID (best-effort across reinstall). Android: fallback only.
  return storedOrNewId();
}

/**
 * Stable per-device id sent as `X-Device-Id` (Fan Awards vote check, post-view dedupe).
 * Native only; web returns null (the dev server may set a test id). Memoised; a failure clears the latch so a later call retries.
 */
export function getDeviceId(): Promise<string | null> {
  if (!pending) {
    pending = resolveDeviceId().catch(() => {
      pending = null;
      return null;
    });
  }
  return pending;
}

/** Test hook. */
export function resetDeviceIdForTests(): void {
  pending = null;
}
