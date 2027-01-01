import { registerPlugin } from '@capacitor/core';

import { captureMessage } from '@/shared/config/sentry';
import { getPlatform } from '@/shared/platform/platform';

/**
 * Android can close the app while the gallery covers it. The app then restarts on Home and the file input that
 * asked is gone; the native side keeps the pick for us (see `FilePickRecoveryPlugin.kt`).
 */
export type PickedFile = { url: string; name: string; type: string };

export type InterruptedPick = {
  /** Screen the gallery was opened from. */
  path?: string;
  /** `missing`: the user reopened the app instead of finishing in the gallery. */
  outcome: 'picked' | 'cancelled' | 'missing';
  file?: PickedFile;
  device: {
    model: string;
    android: string;
    /** `screen`: only the activity was destroyed. `app`: the whole process was killed. */
    closed: 'screen' | 'app';
    dontKeepActivities: boolean;
    ramMb: number;
    exitReason?: number;
  };
};

type FilePickRecoveryPlugin = { take: () => Promise<{ pick?: InterruptedPick } | undefined> };

const FilePickRecovery = registerPlugin<FilePickRecoveryPlugin>('FilePickRecovery');

/** Call once at startup: the pick a restart interrupted, if any. Reports it, so we can see how many users it hits. */
export async function takeInterruptedPick(): Promise<InterruptedPick | null> {
  if (getPlatform() !== 'android') return null;
  let pick: InterruptedPick | undefined;
  try {
    pick = (await FilePickRecovery.take())?.pick;
  } catch {
    return null; // Older native shell without the plugin.
  }
  if (!pick) return null;

  const { path, outcome, device } = pick;
  const screen = path?.replace(/\/\d+/g, '/:id') ?? 'unknown';
  captureMessage('File pick interrupted by an app restart', {
    tags: { screen, outcome, closed: device.closed, dont_keep_activities: device.dontKeepActivities },
    extra: device,
  });
  return pick;
}

/** Load a recovered pick. Throws when the phone no longer shares the file. */
export async function readPickedFile({ url, name, type }: PickedFile): Promise<File> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Picked file is not readable (${response.status})`);
  return new File([await response.blob()], name, { type });
}
