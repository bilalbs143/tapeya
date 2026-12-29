import { useLocation, useNavigate } from 'react-router-dom';
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setCredentials } from '@/shared/store/authSlice';

import { renderWithProviders } from '@/test/renderWithProviders';

const getLaunchUrl = vi.hoisted(() => vi.fn());
const addListener = vi.hoisted(() => vi.fn());
const getDevicePushToken = vi.hoisted(() => vi.fn());
const addPushListener = vi.hoisted(() => vi.fn());

vi.mock('@capacitor/app', () => ({ App: { getLaunchUrl, addListener } }));
vi.mock('@/shared/platform/platform', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isNativePlatform: () => true,
}));
vi.mock('@/shared/native/push', () => ({
  getDevicePushToken,
  getNativePushPlatform: () => 'ios',
  setStoredPushToken: vi.fn(),
  addPushNotificationActionListener: addPushListener,
}));

import { useAppDeepLink } from './useAppDeepLink';
import { usePushNotifications } from './usePushNotifications';

function Screen() {
  useAppDeepLink();
  usePushNotifications();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="path">{useLocation().pathname}</output>
      <button onClick={() => navigate('/shop')}>Shop</button>
      <button onClick={() => navigate('/you')}>You</button>
    </>
  );
}

const path = () => screen.getByLabelText('path').textContent;
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));

async function tap(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle();
}

describe('native navigation effects', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getLaunchUrl.mockResolvedValue(undefined);
    addListener.mockResolvedValue({ remove: vi.fn() });
    getDevicePushToken.mockResolvedValue(null);
    addPushListener.mockResolvedValue({ remove: vi.fn() });
  });

  it('opens the launch link once and never again after the user leaves it', async () => {
    getLaunchUrl.mockResolvedValue({ url: 'https://tapeya.com/reels/5' });
    renderWithProviders(<Screen />);
    await settle();
    expect(path()).toBe('/reels/5');

    await tap('Shop');
    expect(path()).toBe('/shop');
    await tap('You');
    expect(path()).toBe('/you');
    expect(getLaunchUrl).toHaveBeenCalledTimes(1);
  });

  it('still follows a link opened later, from whichever screen is showing', async () => {
    renderWithProviders(<Screen />);
    await settle();
    await tap('Shop');

    expect(addListener).toHaveBeenCalledTimes(1);
    act(() => addListener.mock.calls[0]?.[1]({ url: 'https://tapeya.com/reels/7' }));
    await settle();
    expect(path()).toBe('/reels/7');
  });

  it('registers for push once, not on every screen change', async () => {
    const { store } = renderWithProviders(<Screen />);
    act(() => void store.dispatch(setCredentials({ accessToken: 'test-token', userId: 1 })));
    await settle();
    await tap('Shop');
    await tap('You');
    expect(getDevicePushToken).toHaveBeenCalledTimes(1);
    expect(addPushListener).toHaveBeenCalledTimes(1);

    act(() => addPushListener.mock.calls[0]?.[0]({ deep_link: '/reels/8' }));
    await settle();
    expect(path()).toBe('/reels/8');
  });
});
