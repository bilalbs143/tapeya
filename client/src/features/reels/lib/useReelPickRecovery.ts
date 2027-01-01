import { useEffect, useEffectEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Preferences } from '@capacitor/preferences';

import { APP_PATHS } from '@/shared/config/paths';
import { takeInterruptedPick } from '@/shared/native/filePickRecovery';
import { getPlatform } from '@/shared/platform/platform';

import type { CreateReelLocationState } from './createReelFlow';
import type { ReelUploadDraft } from './reelUploadSession';

const DRAFT_KEY = 'reels.pickDraft';

/** Call before opening the gallery: Android may restart the app behind it, and the typed caption with it. */
export function saveReelPickDraft(draft: ReelUploadDraft): void {
  if (getPlatform() !== 'android') return;
  void Preferences.set({ key: DRAFT_KEY, value: JSON.stringify(draft) }).catch(() => {});
}

async function takeReelPickDraft(): Promise<Partial<ReelUploadDraft>> {
  try {
    const { value } = await Preferences.get({ key: DRAFT_KEY });
    await Preferences.remove({ key: DRAFT_KEY });
    return JSON.parse(value ?? '{}') as Partial<ReelUploadDraft>;
  } catch {
    return {};
  }
}

/** After Android restarted the app behind the gallery: back to the create-reel screen, video and caption included. */
export function useReelPickRecovery(): void {
  const navigate = useNavigate();

  const restore = useEffectEvent(async () => {
    const pick = await takeInterruptedPick();
    if (pick?.path !== APP_PATHS.createReel || pick.outcome === 'missing') return;
    const draft = await takeReelPickDraft();
    const state: CreateReelLocationState = { ...draft, restoreDraft: true, pickedVideo: pick.file };
    navigate(APP_PATHS.createReel, { state });
  });

  useEffect(() => {
    void restore();
  }, []);
}
