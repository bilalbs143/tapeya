// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { captureHtmlVideoFrameJpeg, fitReelPosterDimensions } from './extractReelPoster';

describe('fitReelPosterDimensions', () => {
  it('scales the longest edge down to the max', () => {
    expect(fitReelPosterDimensions(2160, 3840, 1080)).toEqual({ width: 608, height: 1080 });
  });

  it('keeps frames under the max edge as-is (even dimensions)', () => {
    expect(fitReelPosterDimensions(540, 960)).toEqual({ width: 540, height: 960 });
  });
});

describe('captureHtmlVideoFrameJpeg', () => {
  it('returns null when there is no decoded frame', async () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'videoWidth', { get: () => 0 });
    Object.defineProperty(video, 'videoHeight', { get: () => 0 });
    Object.defineProperty(video, 'readyState', { get: () => 0 });
    await expect(captureHtmlVideoFrameJpeg(video)).resolves.toBeNull();
  });

  it('draws the current frame to a JPEG blob', async () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'videoWidth', { get: () => 100 });
    Object.defineProperty(video, 'videoHeight', { get: () => 200 });
    Object.defineProperty(video, 'readyState', { get: () => HTMLMediaElement.HAVE_CURRENT_DATA });

    const toBlob = vi.fn((cb: BlobCallback) => {
      cb(new Blob(['jpeg'], { type: 'image/jpeg' }));
    });
    const drawImage = vi.fn();
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(toBlob);

    const blob = await captureHtmlVideoFrameJpeg(video);
    expect(blob?.type).toBe('image/jpeg');
    expect(drawImage).toHaveBeenCalled();
    getContext.mockRestore();
  });

  it('never rejects when toBlob throws (tainted canvas)', async () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'videoWidth', { get: () => 100 });
    Object.defineProperty(video, 'videoHeight', { get: () => 200 });
    Object.defineProperty(video, 'readyState', { get: () => HTMLMediaElement.HAVE_CURRENT_DATA });
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(() => {
      throw new DOMException('tainted', 'SecurityError');
    });

    await expect(captureHtmlVideoFrameJpeg(video)).resolves.toBeNull();
    getContext.mockRestore();
    toBlob.mockRestore();
  });

  it('sizes the canvas to the requested max edge (details thumb)', async () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'videoWidth', { get: () => 1080 });
    Object.defineProperty(video, 'videoHeight', { get: () => 1920 });
    Object.defineProperty(video, 'readyState', { get: () => HTMLMediaElement.HAVE_CURRENT_DATA });
    const drawImage = vi.fn();
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const toBlob = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((cb: BlobCallback) => cb(new Blob(['j'], { type: 'image/jpeg' })));

    await captureHtmlVideoFrameJpeg(video, 160);
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 90, 160);
    getContext.mockRestore();
    toBlob.mockRestore();
  });
});
