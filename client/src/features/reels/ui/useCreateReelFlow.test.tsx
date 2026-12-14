// @vitest-environment jsdom
import type { ChangeEvent, ReactNode } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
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
  validateReelVideoForUpload: vi.fn(async () => ({ ok: true, durationSec: 10 })),
}));
vi.mock('../lib/extractReelPoster', () => ({
  REEL_THUMB_MAX_EDGE: 160,
  captureHtmlVideoFrameJpeg: (video: unknown, maxEdge?: number) => capture.fn(video, maxEdge),
}));

import { useCreateReelFlow } from './useCreateReelFlow';

function wrapper({ children }: { children: ReactNode }) {
  const store = configureStore({
    reducer: { auth: authReducer, [baseApi.reducerPath]: baseApi.reducer },
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
  return (
    <Provider store={store}>
      <MemoryRouter>{children}</MemoryRouter>
    </Provider>
  );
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
      Object.assign(Object.create(URL), URL, {
        createObjectURL: vi.fn(() => `blob:${++urlSeq}`),
        revokeObjectURL: vi.fn(),
      })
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
});
