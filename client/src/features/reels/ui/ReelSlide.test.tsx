import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';

const platform = vi.hoisted(() => ({ name: 'ios' }));
vi.mock('../lib/playback/platform', () => ({ getReelPlaybackPlatform: () => platform.name }));

import { getActiveReelAttachBusy, resetReelAttachPriorityForTests } from '../lib/playback/networkLock';
import { toDomain } from '../model/schemas';
import { ReelSlide } from './ReelSlide';

const noop = () => {};
let plays: HTMLVideoElement[] = [];

function open(id: number) {
  const view = renderWithProviders(
    <ReelSlide
      reel={toDomain({ id, playback: { type: 'mp4', url: `https://cdn.test/${id}.mp4` } })}
      active
      inPlayerWindow
      isOwn={false}
      onLike={noop}
      onFollow={noop}
      onComments={noop}
      onReport={noop}
      onSave={noop}
      onShare={noop}
    />
  );
  const video = view.container.querySelector('video');
  if (!video) throw new Error('no player');
  return { ...view, video };
}

const wait = (ms: number) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));

describe('closing a reel before it plays', () => {
  beforeEach(() => {
    plays = [];
    resetReelAttachPriorityForTests();
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(noop);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(noop);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      plays.push(this as HTMLVideoElement);
      return Promise.resolve();
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(['ios', 'android', 'web'])('never starts it later on %s', async (name) => {
    platform.name = name;
    const closed: HTMLVideoElement[] = [];
    // Closed at once, a moment later, and once the video has started loading.
    for (const openForMs of [0, 5, 40]) {
      const { video, unmount } = open(closed.length + 1);
      await wait(openForMs);
      unmount();
      closed.push(video);
    }
    // Media events and visibility changes that arrive after the screen is gone.
    for (const video of closed) {
      Object.defineProperty(video, 'readyState', { configurable: true, value: 4 });
      for (const type of ['loadedmetadata', 'loadeddata', 'canplay', 'playing', 'error']) {
        video.dispatchEvent(new Event(type));
      }
    }
    document.dispatchEvent(new Event('visibilitychange'));
    await wait(50);

    expect(plays).toEqual([]);
    expect(closed.filter((video) => video.hasAttribute('src'))).toEqual([]);
    expect(getActiveReelAttachBusy()).toBe(false);
  });

  it('starts the reel that is open', async () => {
    platform.name = 'ios';
    const { video } = open(9);
    await wait(40);
    Object.defineProperty(video, 'readyState', { configurable: true, value: 4 });
    act(() => void video.dispatchEvent(new Event('loadeddata')));
    await wait(10);
    expect(plays).toContain(video);
  });
});
