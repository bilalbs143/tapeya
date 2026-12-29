import { Suspense } from 'react';
import { type RouteObject, useLocation, useRoutes } from 'react-router-dom';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { markAuthHydrated } from '@/shared/store/authSlice';

import { renderWithProviders } from '@/test/renderWithProviders';

const getLaunchUrl = vi.hoisted(() => vi.fn());
const saved = vi.hoisted(() => new Map<string, string>());

vi.mock('@capacitor/app', () => ({
  App: { getLaunchUrl, addListener: () => Promise.resolve({ remove: () => Promise.resolve() }) },
}));
vi.mock('@/shared/platform/platform', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isNativePlatform: () => true,
}));
vi.mock('@/shared/native/secureStorage', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  secureStorage: {
    get: (key: string) => Promise.resolve(saved.get(key) ?? null),
    set: (key: string, value: string) => Promise.resolve(void saved.set(key, value)),
    remove: (key: string) => Promise.resolve(void saved.delete(key)),
  },
}));

import { authRouteObjects } from '@/features/auth';
import { useAppDeepLink } from '@/features/notifications';

import { RequireAuth } from './RequireAuth';
import { RequireGuest } from './RequireGuest';

const routes: RouteObject[] = [
  { element: <RequireGuest />, children: authRouteObjects },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <p>Home</p> },
      { path: '/reels/:id', element: <p>Reel</p> },
    ],
  },
];

function App() {
  useAppDeepLink();
  return (
    <>
      <output aria-label="path">{useLocation().pathname}</output>
      <Suspense fallback={null}>{useRoutes(routes)}</Suspense>
    </>
  );
}

afterEach(() => localStorage.clear());

it('opens a reel link after signing in, reading it only once', async () => {
  localStorage.setItem('tapeya_returning_user', '1');
  getLaunchUrl.mockResolvedValue({ url: 'https://tapeya.com/reels/5' });
  const user = userEvent.setup();
  const { store } = renderWithProviders(<App />);
  await act(async () => void store.dispatch(markAuthHydrated()));

  const path = () => screen.getByLabelText('path').textContent;
  await user.type(await screen.findByRole('textbox', { name: /phone/i }, { timeout: 5000 }), '3001234567');
  await waitFor(() => expect(getLaunchUrl).toHaveBeenCalled());
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  // The code comes back in the local API response, so this screen submits itself.
  await waitFor(() => expect(path()).toBe('/otp'));

  expect(await screen.findByText('Reel', {}, { timeout: 5000 })).toBeInTheDocument();
  expect(path()).toBe('/reels/5');
  expect(getLaunchUrl).toHaveBeenCalledTimes(1);
}, 15_000);
