import { Link, useLocation, useNavigate } from 'react-router-dom';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';

import { SideNav } from './SideNav';

function Screen() {
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="path">{useLocation().pathname}</output>
      <Link to="/reels/5">Open Reel</Link>
      <button onClick={() => navigate(-1)}>Back</button>
      <SideNav user={{ name: 'Sara' }} />
    </>
  );
}

const path = () => screen.getByLabelText('path').textContent;

// One link from each part of the menu: quick action, nav list, own profile.
it.each([
  ['Score', '/quick-match'],
  ['My Orders', '/shop/orders'],
  ['Profile, Sara', '/you'],
])('replaces the reel player when leaving by %s', async (name, to) => {
  renderWithProviders(<Screen />, { route: '/notifications' });
  fireEvent.click(screen.getByRole('link', { name: 'Open Reel' }));
  await waitFor(() => expect(path()).toBe('/reels/5'));
  fireEvent.click(screen.getByRole('link', { name }));
  await waitFor(() => expect(path()).toBe(to));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await waitFor(() => expect(path()).toBe('/notifications'));
});

it('keeps other screens in history', async () => {
  renderWithProviders(<Screen />, { route: '/notifications' });
  fireEvent.click(screen.getByRole('link', { name: 'My Orders' }));
  fireEvent.click(screen.getByRole('link', { name: 'Score' }));
  await waitFor(() => expect(path()).toBe('/quick-match'));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await waitFor(() => expect(path()).toBe('/shop/orders'));
});
