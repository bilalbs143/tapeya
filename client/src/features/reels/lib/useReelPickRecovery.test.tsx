// @vitest-environment jsdom
import { MemoryRouter, useLocation } from 'react-router-dom';
import { Preferences } from '@capacitor/preferences';
import { act, render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const take = vi.hoisted(() => vi.fn());
const platform = vi.hoisted(() => ({ value: 'android' }));
const captureMessage = vi.hoisted(() => vi.fn());

vi.mock('@capacitor/core', async (original) => ({
  ...((await original()) as object),
  registerPlugin: () => ({ takeInterrupted: take }),
}));
vi.mock('@capacitor/preferences', () => {
  const disk = new Map<string, string>();
  return {
    Preferences: {
      get: ({ key }: { key: string }) => Promise.resolve({ value: disk.get(key) ?? null }),
      set: ({ key, value }: { key: string; value: string }) => Promise.resolve(void disk.set(key, value)),
      remove: ({ key }: { key: string }) => Promise.resolve(void disk.delete(key)),
    },
  };
});
vi.mock('@/shared/platform/platform', () => ({ getPlatform: () => platform.value, isNativePlatform: () => true }));
vi.mock('@/shared/config/sentry', () => ({ captureMessage, captureException: vi.fn() }));

import { saveReelPickDraft, useReelPickRecovery } from './useReelPickRecovery';

const device = {
  model: 'OPPO CPH1989',
  android: '11',
  closed: 'screen',
  dontKeepActivities: true,
  ramMb: 7666,
  freeMb: 4200,
};
const file = { url: 'https://localhost/_capacitor_content_/media/1', name: 'clip.mp4', type: 'video/mp4' };

async function start() {
  let location: ReturnType<typeof useLocation> | undefined;
  function App() {
    useReelPickRecovery();
    location = useLocation();
    return null;
  }
  await act(async () => {
    render(<App />, { wrapper: MemoryRouter });
  });
  return location;
}

beforeEach(async () => {
  take.mockReset();
  captureMessage.mockReset();
  platform.value = 'android';
  await Preferences.remove({ key: 'reels.pickDraft' });
});

it('reopens the create screen with the video and caption, and reports it', async () => {
  saveReelPickDraft({ caption: 'Six!', hashtags: 'cricket' });
  take.mockResolvedValue({ pick: { path: '/create/reel', outcome: 'picked', file, device } });

  const location = await start();

  expect(location).toMatchObject({
    pathname: '/create/reel',
    state: { caption: 'Six!', hashtags: 'cricket', restoreDraft: true, pickedVideo: file },
  });
  expect(captureMessage).toHaveBeenCalledWith(expect.any(String), {
    tags: { screen: '/create/reel', outcome: 'picked', closed: 'screen', dont_keep_activities: true },
    extra: device,
  });
});

it('reopens the create screen without a video when nothing was picked', async () => {
  take.mockResolvedValue({ pick: { path: '/create/reel', outcome: 'cancelled', device } });
  const location = await start();
  expect(location?.pathname).toBe('/create/reel');
  expect(location?.state).not.toHaveProperty('pickedVideo.url');
});

it('only reports a pick from another screen, without ids', async () => {
  take.mockResolvedValue({ pick: { path: '/shop/products/42', outcome: 'picked', file, device } });
  expect(await start()).toMatchObject({ pathname: '/' });
  expect(captureMessage.mock.calls[0]?.[1]).toMatchObject({ tags: { screen: '/shop/products/:id' } });
});

it('stays on Home after a normal start, an older native shell, or on iPhone', async () => {
  take.mockResolvedValue(undefined);
  expect(await start()).toMatchObject({ pathname: '/' });
  take.mockRejectedValue(new Error('not implemented'));
  expect(await start()).toMatchObject({ pathname: '/' });
  platform.value = 'ios';
  take.mockClear();
  expect(await start()).toMatchObject({ pathname: '/' });
  expect(take).not.toHaveBeenCalled();
  expect(captureMessage).not.toHaveBeenCalled();
});
