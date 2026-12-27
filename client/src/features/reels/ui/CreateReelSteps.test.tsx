// @vitest-environment jsdom
import { createRef } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { baseApi } from '@/shared/api/baseApi';
import { authReducer } from '@/shared/store/authSlice';

import { CREATE_REEL_STEPS } from '../lib/createReelFlow';
import type { ReelPreviewIssue } from '../lib/useReelPreviewPlayback';
import { CreateReelSteps } from './CreateReelSteps';

function renderPreviewStep(previewIssue: ReelPreviewIssue | null) {
  const actions = { openPicker: vi.fn(), retryPreview: vi.fn(), goDetails: vi.fn() };
  const store = configureStore({
    reducer: { auth: authReducer, [baseApi.reducerPath]: baseApi.reducer },
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <CreateReelSteps
          {...actions}
          header={null}
          step={CREATE_REEL_STEPS.PREVIEW}
          setStep={vi.fn()}
          videoRef={createRef()}
          hashRef={createRef()}
          previewUrl="blob:a"
          thumbUrl={null}
          previewIssue={previewIssue}
          selectedFile={null}
          caption=""
          setCaption={vi.fn()}
          hashtags=""
          setHashtags={vi.fn()}
          hashEditing={false}
          setHashEditing={vi.fn()}
          hashLabel="Hashtags"
          captionMax={100}
          fromPost={false}
          error={null}
          limitsHint=""
          settingsError={false}
          refetchSettings={vi.fn()}
          uploadUploading={false}
          isValidatingFile={false}
          isBusyPublishing={false}
          handlePublish={vi.fn()}
        />
      </MemoryRouter>
    </Provider>
  );
  return actions;
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

describe('CreateReelSteps preview failures', () => {
  afterEach(cleanup);

  it('blocks Next and asks for the video again when it can no longer be read', () => {
    const actions = renderPreviewStep('unreadable');
    expect(button('Next').disabled).toBe(true);
    fireEvent.click(button('Pick Again'));
    expect(actions.openPicker).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Try Again' })).toBeNull();
  });

  it('still lets a video the phone cannot play be posted', () => {
    const actions = renderPreviewStep('failed');
    fireEvent.click(button('Try Again'));
    expect(actions.retryPreview).toHaveBeenCalledTimes(1);
    fireEvent.click(button('Next'));
    expect(actions.goDetails).toHaveBeenCalledTimes(1);
  });
});
