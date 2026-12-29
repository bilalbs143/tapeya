import { useLocation, useNavigate } from 'react-router-dom';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';

vi.mock('../lib/reelUploadSession', async (importOriginal) => {
  const session = {
    status: 'success',
    percent: 100,
    stage: 'finishing',
    error: null,
    retryable: false,
    needsVideoChange: false,
    reelId: 12,
  };
  return { ...(await importOriginal<object>()), useReelUploadSession: () => session };
});

import { ReelUploadProgressDialog } from './ReelUploadProgressDialog';

function Screen() {
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="path">{useLocation().pathname}</output>
      <button onClick={() => navigate('/shop')}>Shop</button>
    </>
  );
}

const path = () => screen.getByLabelText('path').textContent;

it('opens the posted reel once, and does not pull the user back to it', async () => {
  renderWithProviders(
    <>
      <Screen />
      <ReelUploadProgressDialog />
    </>,
    { route: '/create/reel' }
  );
  await waitFor(() => expect(path()).toBe('/reels/12'));
  fireEvent.click(screen.getByText('Shop'));
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(path()).toBe('/shop');
});
