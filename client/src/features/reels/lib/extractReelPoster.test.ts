import { afterEach, describe, expect, it, vi } from 'vitest';

import { captureHtmlVideoFrameJpeg, fitReelPosterDimensions } from './extractReelPoster';

describe('fitReelPosterDimensions', () => {
  it('keeps frames within the max edge and even dimensions', () => {
    expect(fitReelPosterDimensions(720, 960)).toEqual({ width: 720, height: 960 });
  });

  it('scales down long edges', () => {
    expect(fitReelPosterDimensions(2160, 3840)).toEqual({ width: 608, height: 1080 });
  });

  it('rejects non-positive sizes', () => {
    expect(fitReelPosterDimensions(0, 100)).toEqual({ width: 1, height: 1 });
  });
});

describe('captureHtmlVideoFrameJpeg', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mockVideo(partial: Partial<HTMLVideoElement> = {}): HTMLVideoElement {
    return {
      videoWidth: 100,
      videoHeight: 100,
      readyState: HTMLMediaElement.HAVE_CURRENT_DATA,
      ...partial,
    } as HTMLVideoElement;
  }

  function mockCanvasCreateElement(canvas: Partial<HTMLCanvasElement>) {
    const orig = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string, options?: ElementCreationOptions) => {
      if (tag !== 'canvas') return orig(tag, options);
      return canvas as HTMLCanvasElement;
    });
  }

  it('returns null when the video has no decoded frame', async () => {
    await expect(captureHtmlVideoFrameJpeg(mockVideo({ videoWidth: 0 }))).resolves.toBeNull();
    await expect(
      captureHtmlVideoFrameJpeg(mockVideo({ readyState: HTMLMediaElement.HAVE_NOTHING }))
    ).resolves.toBeNull();
  });

  it('resolves null instead of rejecting when toBlob throws SecurityError', async () => {
    const drawImage = vi.fn();
    const toBlob = vi.fn(() => {
      throw new DOMException('Tainted canvases may not be exported.', 'SecurityError');
    });
    mockCanvasCreateElement({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }) as unknown as CanvasRenderingContext2D,
      toBlob,
    });

    await expect(captureHtmlVideoFrameJpeg(mockVideo())).resolves.toBeNull();
    expect(drawImage).toHaveBeenCalled();
    expect(toBlob).toHaveBeenCalled();
  });

  it('returns the JPEG blob when capture succeeds', async () => {
    const blob = new Blob(['x'], { type: 'image/jpeg' });
    mockCanvasCreateElement({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D,
      toBlob: (cb: BlobCallback) => cb(blob),
    });

    await expect(captureHtmlVideoFrameJpeg(mockVideo())).resolves.toBe(blob);
  });
});
