import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  listenToYoutubeEmbed,
  parseYoutubePlayerInfo,
  postYoutubeCommand,
  restoreHtmlVideo,
  restoreYoutubeEmbed,
  startHtmlVideoSuppress,
  startYoutubeEmbedSuppressLoop,
  suppressHtmlVideo,
  suppressYoutubeEmbed,
} from './playbackSuppress';

function mockIframe() {
  const postMessage = vi.fn();
  const contentWindow = { postMessage } as unknown as Window;
  const iframe = { contentWindow } as unknown as HTMLIFrameElement;
  return { iframe, postMessage, contentWindow };
}

function commandCalls(postMessage: ReturnType<typeof vi.fn>) {
  return postMessage.mock.calls.map(([payload]) => JSON.parse(String(payload)) as { event: string; func?: string });
}

function mockVideo({ muted = false, paused = false }: { muted?: boolean; paused?: boolean } = {}) {
  const play = vi.fn().mockResolvedValue(undefined);
  const pause = vi.fn(function (this: { paused: boolean }) {
    this.paused = true;
  });
  const video = {
    muted,
    paused,
    play,
    pause,
  } as unknown as HTMLVideoElement;
  return { video, play, pause };
}

describe('playbackSuppress — HTML5', () => {
  it('mute mode only flips muted', () => {
    const { video, pause } = mockVideo({ muted: false, paused: false });
    const snapshot = suppressHtmlVideo(video, 'mute');
    expect(video.muted).toBe(true);
    expect(pause).not.toHaveBeenCalled();
    expect(snapshot).toEqual({ muted: false, paused: false });

    restoreHtmlVideo(video, snapshot, 'mute');
    expect(video.muted).toBe(false);
  });

  it('pause mode mutes and pauses, then resumes only if it was playing', () => {
    const { video, pause, play } = mockVideo({ muted: false, paused: false });
    const snapshot = suppressHtmlVideo(video, 'pause');
    expect(video.muted).toBe(true);
    expect(pause).toHaveBeenCalledOnce();

    restoreHtmlVideo(video, snapshot, 'pause');
    expect(video.muted).toBe(false);
    expect(play).toHaveBeenCalledOnce();
  });

  it('pause mode does not resume a clip the viewer had paused', () => {
    const { video, play } = mockVideo({ muted: false, paused: true });
    const snapshot = suppressHtmlVideo(video, 'pause');
    restoreHtmlVideo(video, snapshot, 'pause');
    expect(play).not.toHaveBeenCalled();
    expect(video.muted).toBe(false);
  });

  it('startHtmlVideoSuppress restores on cleanup', () => {
    const { video, pause } = mockVideo({ muted: false, paused: false });
    const stop = startHtmlVideoSuppress(() => video, 'pause');
    expect(pause).toHaveBeenCalledOnce();
    stop();
    expect(video.muted).toBe(false);
  });
});

describe('parseYoutubePlayerInfo', () => {
  it('reads muted and paused from infoDelivery payloads', () => {
    expect(parseYoutubePlayerInfo({ event: 'infoDelivery', info: { muted: false, playerState: 1 } })).toEqual({
      muted: false,
      paused: false,
    });
    expect(parseYoutubePlayerInfo(JSON.stringify({ info: { muted: true, playerState: 2 } }))).toEqual({
      muted: true,
      paused: true,
    });
    expect(parseYoutubePlayerInfo('not-json')).toBeNull();
  });
});

describe('playbackSuppress — YouTube', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('mute mode posts mute only; restore unMutes only when prior was unmuted', () => {
    const { iframe, postMessage } = mockIframe();

    suppressYoutubeEmbed(iframe, 'mute');
    expect(commandCalls(postMessage)).toEqual([{ event: 'command', func: 'mute', args: [] }]);

    postMessage.mockClear();
    restoreYoutubeEmbed(iframe, { mode: 'mute', snapshot: { muted: false, paused: false } });
    expect(commandCalls(postMessage)).toEqual([{ event: 'command', func: 'unMute', args: [] }]);

    postMessage.mockClear();
    restoreYoutubeEmbed(iframe, { mode: 'mute', snapshot: { muted: true, paused: false } });
    expect(commandCalls(postMessage)).toEqual([]);
  });

  it('pause mode resumes only when prior was playing', () => {
    const { iframe, postMessage } = mockIframe();

    restoreYoutubeEmbed(iframe, { mode: 'pause', snapshot: { muted: true, paused: true } });
    expect(commandCalls(postMessage)).toEqual([]);

    postMessage.mockClear();
    restoreYoutubeEmbed(iframe, { mode: 'pause', snapshot: { muted: false, paused: false } });
    expect(commandCalls(postMessage)).toEqual([
      { event: 'command', func: 'playVideo', args: [] },
      { event: 'command', func: 'unMute', args: [] },
    ]);
  });

  it('keeps YouTube muted after break when the viewer was muted', () => {
    const { iframe, postMessage, contentWindow } = mockIframe();
    const stop = startYoutubeEmbedSuppressLoop(iframe, { mode: 'mute' });

    // Pre-suppress snapshot: viewer was muted.
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ event: 'infoDelivery', info: { muted: true, playerState: 1 } }),
        source: contentWindow,
      })
    );

    vi.advanceTimersByTime(250);
    expect(commandCalls(postMessage).some((c) => c.func === 'mute')).toBe(true);

    postMessage.mockClear();
    stop();
    expect(commandCalls(postMessage).some((c) => c.func === 'unMute')).toBe(false);
  });

  it('pause mode does not playVideo when the viewer had paused', () => {
    const { iframe, postMessage, contentWindow } = mockIframe();
    const stop = startYoutubeEmbedSuppressLoop(iframe, { mode: 'pause' });

    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ event: 'infoDelivery', info: { muted: false, playerState: 2 } }),
        source: contentWindow,
      })
    );

    vi.advanceTimersByTime(250);
    postMessage.mockClear();
    stop();

    expect(commandCalls(postMessage).some((c) => c.func === 'playVideo')).toBe(false);
    expect(commandCalls(postMessage).some((c) => c.func === 'unMute')).toBe(true);
  });

  it('stops retrying once the embed reports muted', () => {
    const { iframe, postMessage, contentWindow } = mockIframe();
    startYoutubeEmbedSuppressLoop(iframe, { mode: 'mute' });
    vi.advanceTimersByTime(250);

    postMessage.mockClear();
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ event: 'infoDelivery', info: { muted: true, playerState: 1 } }),
        source: contentWindow,
      })
    );

    postMessage.mockClear();
    vi.advanceTimersByTime(800);
    expect(commandCalls(postMessage).filter((c) => c.func === 'mute')).toHaveLength(0);
  });

  it('no-ops command helpers without an iframe', () => {
    expect(() => postYoutubeCommand(null, 'mute')).not.toThrow();
    expect(() => listenToYoutubeEmbed(null)).not.toThrow();
    expect(() => suppressYoutubeEmbed(null, 'mute')).not.toThrow();
    expect(() => restoreYoutubeEmbed(null, { mode: 'mute', snapshot: { muted: true, paused: false } })).not.toThrow();
  });
});
