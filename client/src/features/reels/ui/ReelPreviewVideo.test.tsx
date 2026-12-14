// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ value: 'android' as 'web' | 'ios' | 'android' }));
vi.mock('@/shared/platform/platform', () => ({ getPlatform: () => platform.value }));

import { ReelPreviewVideo } from './ReelPreviewVideo';

function renderVideo() {
  const { container } = render(<ReelPreviewVideo src="blob:a" videoRef={{ current: null }} />);
  const video = container.querySelector('video');
  if (!video) throw new Error('no video');
  return video;
}

describe('ReelPreviewVideo', () => {
  beforeEach(() => {
    platform.value = 'android';
  });

  it('stays hidden on Android until the first frame decodes', () => {
    const video = renderVideo();
    expect(video).toHaveClass('opacity-0');
    fireEvent.loadedData(video);
    expect(video).not.toHaveClass('opacity-0');
  });

  it('is visible straight away on iOS, where Low Power Mode needs its play button', () => {
    platform.value = 'ios';
    expect(renderVideo()).not.toHaveClass('opacity-0');
  });
});
