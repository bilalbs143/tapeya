import { Link } from 'react-router-dom';
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_PATHS } from '@/shared/config/paths';
import { dialogStore } from '@/shared/dialogs';
import { REPEATING_DIALOG_REMINDER_COOLDOWN_MS } from '@/shared/lib/dialogReminderCooldown';
import { markAuthHydrated, setCredentials } from '@/shared/store/authSlice';

import { renderWithProviders } from '@/test/renderWithProviders';

import { ProgrammaticDialogPrompts } from './ProgrammaticDialogPrompts';

const native = vi.hoisted(() => ({ installedVersion: '1.0.0' }));

vi.mock('@/shared/native/useNativeStoreVersionInfo', () => ({
  useNativeStoreVersionInfo: () => ({
    isNativeMobile: true,
    isSettingsReady: true,
    settingsRows: [{}],
    installedVersion: native.installedVersion,
    configuredVersion: '1.1.0',
    storeUrl: 'https://store.example/tapeya',
    storeName: 'App Store',
  }),
}));

function Screen() {
  return (
    <>
      <Link to={APP_PATHS.register}>Register</Link>
      <Link to={APP_PATHS.otp}>Code</Link>
      <ProgrammaticDialogPrompts />
    </>
  );
}

function open(route: string) {
  const view = renderWithProviders(<Screen />, { route });
  act(() => void view.store.dispatch(markAuthHydrated()));
  return view;
}

const prompt = () => screen.queryByText('Update Available');

describe('app update prompt', () => {
  beforeEach(() => {
    localStorage.clear();
    for (const { id } of dialogStore.getSnapshot()) dialogStore.close(id);
    native.installedVersion = '1.0.0';
  });

  it.each([APP_PATHS.login, APP_PATHS.register])('shows on %s', async (route) => {
    open(route);
    expect(await screen.findByText('Update Available')).toBeInTheDocument();
  });

  it.each([APP_PATHS.otp, '/'])('stays away on %s', (route) => {
    open(route);
    expect(prompt()).toBeNull();
  });

  it('stays away when the app is up to date', () => {
    native.installedVersion = '1.1.0';
    open(APP_PATHS.login);
    expect(prompt()).toBeNull();
  });

  it('does not come straight back on the next screen once dismissed', async () => {
    open(APP_PATHS.login);
    await screen.findByText('Update Available');
    act(() => dialogStore.getSnapshot().forEach(({ id }) => dialogStore.close(id)));
    fireEvent.click(screen.getByText('Register'));
    expect(dialogStore.getSnapshot()).toHaveLength(0);
  });

  it('waits for the saved session to be read', async () => {
    const { store } = renderWithProviders(<Screen />, { route: APP_PATHS.login });
    expect(dialogStore.getSnapshot()).toHaveLength(0);
    act(() => void store.dispatch(markAuthHydrated()));
    expect(await screen.findByText('Update Available')).toBeInTheDocument();
  });

  it('closes when moving on to the code screen', async () => {
    open(APP_PATHS.login);
    await screen.findByText('Update Available');
    fireEvent.click(screen.getByText('Code'));
    expect(dialogStore.getSnapshot()).toHaveLength(0);
  });

  it('stays quiet after signing in, then reminds again once the wait is over', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ data: null })));
    try {
      const { store } = open(APP_PATHS.login);
      act(() => dialogStore.getSnapshot().forEach(({ id }) => dialogStore.close(id)));
      await act(async () => {
        store.dispatch(setCredentials({ accessToken: 'test-token', userId: 1 }));
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(dialogStore.getSnapshot()).toHaveLength(0);
      await act(() => vi.advanceTimersByTimeAsync(REPEATING_DIALOG_REMINDER_COOLDOWN_MS));
      expect(dialogStore.getSnapshot()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
