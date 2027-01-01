// @vitest-environment jsdom
import type { ChangeEvent, ReactNode } from 'react';
import { Provider } from 'react-redux';
import { type InitialEntry, MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { baseApi } from '@/shared/api/baseApi';
import { env } from '@/shared/config/env';
import { authReducer } from '@/shared/store/authSlice';

import { server } from '@/test/server';

import { CREATE_REEL_STEPS } from '../lib/createReelFlow';

const preview = vi.hoisted(() => ({ issue: null as 'failed' | null }));
const capture = vi.hoisted(() => ({ fn: vi.fn<(video: unknown, maxEdge?: number) => Promise<Blob | null>>() }));

vi.mock('../lib/useReelPreviewPlayback', () => ({
  useReelPreviewPlayback: () => ({ issue: preview.issue, retryFromTap: vi.fn() }),
}));
vi.mock('../lib/reelVideoFormats', () => ({
  formatReelMaxUploadLabel: () => null,
  UNREADABLE_VIDEO_MESSAGE: 'unreadable',
  validateReelVideoForUpload: vi.fn(async () => ({ ok: true, durationSec: 10 })),
}));
vi.mock('../lib/extractReelPoster', () => ({
  REEL_THUMB_MAX_EDGE: 160,
  captureHtmlVideoFrameJpeg: (video: unknown, maxEdge?: number) => capture.fn(video, maxEdge),
}));

import { useCreateReelFlow } from './useCreateReelFlow';

function wrapper({ children, entry = '/' }: { children: ReactNode; entry?: InitialEntry }) {
  const store = configureStore({
    reducer: { auth: authReducer, [baseApi.reducerPath]: baseApi.reducer },
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
  return (
    <Provider store={store}>
      <MemoryRouter initialEntries={[entry]}>{children}</MemoryRouter>
    </Provider>
  );
}

const PICKED_URL = 'https://localhost/_capacitor_content_/1';

/** As `useReelPickRecovery` opens the screen after Android restarted the app. */
function renderRecovered() {
  const pickedVideo = { url: PICKED_URL, name: 'a.mp4', type: 'video/mp4' };
  const state = { caption: 'Six!', hashtags: 'cricket', restoreDraft: true, pickedVideo };
  return renderHook(() => useCreateReelFlow(), {
    wrapper: ({ children }) => wrapper({ children, entry: { pathname: '/create/reel', state } }),
  });
}

let urlSeq = 0;

function pickEvent(name: string): ChangeEvent<HTMLInputElement> {
  const file = new File(['x'], name, { type: 'video/mp4' });
  return { target: { files: [file], value: name } } as unknown as ChangeEvent<HTMLInputElement>;
}

async function renderAtPreview() {
  const hook = renderHook(() => useCreateReelFlow(), { wrapper });
  await act(async () => {
    await hook.result.current.handleFileChange(pickEvent('a.mp4'));
  });
  hook.result.current.videoRef.current = document.createElement('video');
  expect(hook.result.current.step).toBe(CREATE_REEL_STEPS.PREVIEW);
  return hook;
}

describe('useCreateReelFlow — Next / details thumb', () => {
  beforeEach(() => {
    preview.issue = null;
    capture.fn.mockReset();
    urlSeq = 0;
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = vi.fn(() => `blob:${++urlSeq}`);
        static override revokeObjectURL = vi.fn();
      }
    );
    server.use(http.get(`${env.VITE_API_URL}/system-settings`, () => HttpResponse.json({ data: [], type: 'SUCCESS' })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens Details immediately even when the capture never settles', async () => {
    capture.fn.mockReturnValue(new Promise<Blob | null>(() => {}));
    const { result } = await renderAtPreview();
    act(() => result.current.goDetails());
    expect(result.current.step).toBe(CREATE_REEL_STEPS.DETAILS);
    expect(capture.fn).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 160);
  });

  it('skips capture for an undecodable preview and still opens Details', async () => {
    preview.issue = 'failed';
    const { result } = await renderAtPreview();
    act(() => result.current.goDetails());
    expect(result.current.step).toBe(CREATE_REEL_STEPS.DETAILS);
    expect(capture.fn).not.toHaveBeenCalled();
    expect(result.current.thumbUrl).toBeNull();
  });

  it('shows the captured still as the details thumb', async () => {
    capture.fn.mockResolvedValue(new Blob(['jpg'], { type: 'image/jpeg' }));
    const { result } = await renderAtPreview();
    await act(async () => {
      result.current.goDetails();
      await Promise.resolve();
    });
    expect(result.current.thumbUrl).toMatch(/^blob:/);
  });

  it('drops a capture that finishes after a new file was picked', async () => {
    let finish: (b: Blob | null) => void = () => {};
    capture.fn.mockReturnValue(
      new Promise<Blob | null>((resolve) => {
        finish = resolve;
      })
    );
    const { result } = await renderAtPreview();
    act(() => result.current.goDetails());
    await act(async () => {
      await result.current.handleFileChange(pickEvent('b.mp4'));
    });
    await act(async () => {
      finish(new Blob(['old'], { type: 'image/jpeg' }));
      await Promise.resolve();
    });
    expect(result.current.thumbUrl).toBeNull();
  });

  it('opens the preview with a video recovered after a restart', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('video')));
    const { result } = renderRecovered();
    expect(result.current.isValidatingFile).toBe(true);
    await waitFor(() => expect(result.current.step).toBe(CREATE_REEL_STEPS.PREVIEW));
    expect(result.current.selectedFile).toMatchObject({ name: 'a.mp4', type: 'video/mp4' });
    expect(result.current).toMatchObject({ caption: 'Six!', hashtags: 'cricket' });
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === PICKED_URL)).toHaveLength(1);
    expect(result.current.isValidatingFile).toBe(false);
  });

  it('asks for the video again when the phone no longer shares it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    const { result } = renderRecovered();
    await waitFor(() => expect(result.current.error).toBe('unreadable'));
    expect(result.current).toMatchObject({ step: CREATE_REEL_STEPS.EMPTY, isValidatingFile: false });
  });
});
