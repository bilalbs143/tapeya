import { configureStore } from '@reduxjs/toolkit';
import { beforeEach, expect, it, vi } from 'vitest';

import { env } from '@/shared/config/env';
import type { sendForm } from '@/shared/files/sendForm';
import { authReducer } from '@/shared/store/authSlice';

const send = vi.hoisted(() => vi.fn<typeof sendForm>());
vi.mock('@/shared/files/sendForm', async (original) => ({ ...(await original<object>()), sendForm: send }));
vi.mock('@/shared/native/deviceId', () => ({ getDeviceId: () => Promise.resolve('device-1') }));

import { dialogStore } from '@/shared/dialogs/dialogStore';

import { baseApi, endExpiredSession } from './baseApi';
import { mediaApi } from './mediaApi';

const file = new File(['logo'], 'logo.png', { type: 'image/png' });
const upload = () => {
  const store = configureStore({
    reducer: { auth: authReducer, [baseApi.reducerPath]: baseApi.reducer },
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
  return store.dispatch(mediaApi.endpoints.uploadMedia.initiate({ type: 'team', id: 7, field: 'logo', file }));
};

beforeEach(() => send.mockReset());

it('sends files through sendForm, with the headers every request has', async () => {
  send.mockResolvedValue({ data: { type: 'SUCCESS', data: { url: 'https://cdn.test/logo.png' } } });
  expect(await upload()).toEqual({ data: { url: 'https://cdn.test/logo.png' } });
  const sent = send.mock.calls[0]?.[0];
  expect(sent).toMatchObject({
    url: `${env.VITE_API_URL}/media/team/7/logo`,
    headers: { Accept: 'application/json', 'X-Device-Id': 'device-1', 'X-Platform': 'web' },
    signal: expect.any(AbortSignal),
  });
  // The browser adds the multipart boundary itself; a header of ours would break it.
  expect(sent?.headers).not.toHaveProperty('Content-Type');
  expect(sent?.body.get('file')).toMatchObject({ name: 'logo.png', type: 'image/png' });
});

it('passes on what the server refused', async () => {
  const error = { status: 422, data: { message: 'Too big' } };
  send.mockResolvedValue({ error });
  expect(await upload()).toEqual({ error });
});

it('ends the session after a 401, unless the user has logged in again since', async () => {
  const open = vi.spyOn(dialogStore, 'open').mockImplementation(() => undefined as never);
  const dispatch = vi.fn();
  const store = { getState: () => ({ auth: { accessToken: 'new' } }), dispatch };
  await endExpiredSession('old', store);
  await endExpiredSession(null, store);
  expect(open).not.toHaveBeenCalled();
  await endExpiredSession('new', store);
  expect(open).toHaveBeenCalledWith('sessionExpired', expect.anything());
});

it('says once that the session expired when several parts get a 401 together', async () => {
  const open = vi.spyOn(dialogStore, 'open').mockImplementation(() => undefined as never);
  open.mockClear();
  const store = { getState: () => ({ auth: { accessToken: 'token' } }), dispatch: vi.fn() };
  await Promise.all([1, 2, 3].map(() => endExpiredSession('token', store)));
  expect(open).toHaveBeenCalledTimes(1);
});
