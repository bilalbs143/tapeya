import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { baseApi } from '@/shared/api/baseApi';
import { authReducer } from '@/shared/store/authSlice';

const realtime = vi.hoisted(() => {
  const handlers = new Map<string, (raw: unknown) => void>();
  const channel = {
    listen: vi.fn((event: string, cb: (raw: unknown) => void) => {
      handlers.set(event, cb);
      return channel;
    }),
    stopListening: vi.fn((event: string) => {
      handlers.delete(event);
      return channel;
    }),
  };
  const client = { channel: vi.fn(() => channel), leave: vi.fn() };
  return { handlers, channel, client, release: vi.fn() };
});

vi.mock('@/shared/config/realtime', () => ({
  isRealtimeConfigured: () => true,
  acquireRealtimeClient: () => realtime.client,
  releaseRealtimeClient: realtime.release,
}));

import { AWARD_CATEGORY_REVEALED_EVENT, useAwardCeremonyChannel } from './useAwardCeremonyChannel';

function makeStore() {
  return configureStore({
    reducer: { auth: authReducer, [baseApi.reducerPath]: baseApi.reducer },
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
}

describe('useAwardCeremonyChannel', () => {
  beforeEach(() => {
    realtime.handlers.clear();
    vi.clearAllMocks();
  });

  it('invalidates the show on a reveal and leaves the channel on unmount', () => {
    const store = makeStore();
    const dispatchSpy = vi.spyOn(store, 'dispatch');
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;

    const { unmount } = renderHook(() => useAwardCeremonyChannel('awards.show.7', 'fan-awards-2026'), { wrapper });

    expect(realtime.client.channel).toHaveBeenCalledWith('awards.show.7');
    realtime.handlers.get(AWARD_CATEGORY_REVEALED_EVENT)?.({ show_id: 7, category_id: 12, winners: [] });

    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'api/invalidateTags',
        payload: [{ type: 'AwardShow', id: 'fan-awards-2026' }],
      })
    );

    unmount();
    expect(realtime.client.leave).toHaveBeenCalledWith('awards.show.7');
    expect(realtime.release).toHaveBeenCalledWith(realtime.client);
  });

  it('does not subscribe without a channel or to an unexpected channel name', () => {
    const store = makeStore();
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;

    renderHook(() => useAwardCeremonyChannel(null, 'fan-awards-2026'), { wrapper });
    renderHook(() => useAwardCeremonyChannel('private-user.1', 'fan-awards-2026'), { wrapper });

    expect(realtime.client.channel).not.toHaveBeenCalled();
  });
});
