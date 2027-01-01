import type { ThunkDispatch, UnknownAction } from '@reduxjs/toolkit';
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

import { dialogStore } from '@/shared/dialogs/dialogStore';
import { sendForm } from '@/shared/files/sendForm';
import { forgetEntries } from '@/shared/lib/entryMemory';
import { getDeviceId } from '@/shared/native/deviceId';
import { getPlatform } from '@/shared/platform/platform';
import { clearAuthSession } from '@/shared/store/authSession';
import { selectAccessToken } from '@/shared/store/authSlice';

import { env } from '../config/env';
import { APP_PATHS } from '../config/paths';

/** Central RTK Query tag union — typos fail the build instead of skipping invalidation. */
export const TAG_TYPES = [
  'User',
  'Tournament',
  'TournamentStandings',
  'TournamentSeasonStats',
  'Team',
  'TeamSquad',
  'TournamentSquadOccupancy',
  'Match',
  'MatchState',
  'Scorecard',
  'GraphicTheme',
  'GraphicSession',
  'Post',
  'Reel',
  'Highlight',
  'Shop',
  'VendorShop',
  'LiveScores',
  'LiveStreams',
  'HeroSlider',
  'Notification',
  'InterestCampaign',
  'AwardShow',
  'AwardViewer',
  'DramaSerial',
  'DramaEpisode',
  'Enums',
  'Location',
] as const;
export type ApiTag = (typeof TAG_TYPES)[number];

/** Laravel returns 401 for bad OTP — that is not a session expiry. */
const PUBLIC_AUTH_PATHS = ['/auth/request-otp', '/auth/verify-otp', '/auth/register'] as const;

function resolveRequestUrl(args: unknown): string {
  if (typeof args === 'string') return args;
  if (typeof args === 'object' && args !== null && 'url' in args && typeof args.url === 'string') {
    return args.url;
  }
  return '';
}

function isPublicAuthRequest(url: string): boolean {
  return PUBLIC_AUTH_PATHS.some((path) => url.includes(path));
}

/** RTK `getState()` is untyped here; `selectAccessToken` only needs `{ auth }`. */
type AuthTokenState = Parameters<typeof selectAccessToken>[0];

function accessTokenFrom(getState: () => unknown): string | null {
  return selectAccessToken(getState() as AuthTokenState);
}

async function requestHeaders(getState: () => unknown): Promise<Record<string, string>> {
  const token = accessTokenFrom(getState);
  const deviceId = await getDeviceId();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    Accept: 'application/json',
    'X-Platform': getPlatform(),
    ...(deviceId ? { 'X-Device-Id': deviceId } : {}),
  };
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: env.VITE_API_URL,
  prepareHeaders: async (headers, { getState }) => {
    for (const [name, value] of Object.entries(await requestHeaders(getState))) headers.set(name, value);
    return headers;
  },
});

export const baseApi = createApi({
  reducerPath: 'api',
  tagTypes: TAG_TYPES,
  baseQuery: async (args, api, extraOptions) => {
    const form = typeof args === 'object' && args.body instanceof FormData ? args.body : null;

    if (!form && typeof args === 'object' && args !== null) {
      args.headers = { 'Content-Type': 'application/json', ...(args.headers ?? {}) };
    }

    const tokenAtStart = accessTokenFrom(api.getState);
    const result = form
      ? await sendForm({
          url: `${env.VITE_API_URL}${resolveRequestUrl(args)}`,
          method: typeof args === 'object' ? args.method : undefined,
          body: form,
          headers: await requestHeaders(api.getState),
          signal: api.signal,
        })
      : await rawBaseQuery(args, api, extraOptions);

    // 401 on a protected route = session expiry (OTP failure is also 401).
    if (result.error?.status === 401 && !isPublicAuthRequest(resolveRequestUrl(args))) {
      await endExpiredSession(tokenAtStart, api);
    }

    return result;
  },
  endpoints: () => ({}),
});

type SessionStore = { getState: () => unknown; dispatch: ThunkDispatch<unknown, unknown, UnknownAction> };

let endingSession = false;

/**
 * After a 401: sign out and say so. Only when the request had a token AND that token is still the current
 * session — avoids boot races (/me before hydrate) and stale in-flight 401s wiping a freshly logged-in session.
 * Requests sent together can all get a 401: only the first one acts.
 */
export async function endExpiredSession(
  tokenAtStart: string | null | undefined,
  { getState, dispatch }: SessionStore
): Promise<void> {
  if (endingSession || !tokenAtStart || accessTokenFrom(getState) !== tokenAtStart) return;
  endingSession = true;
  try {
    await endSession(dispatch);
  } finally {
    endingSession = false;
  }
  // dialogStore is callable outside React — §13.1
  dialogStore.open('sessionExpired', {
    onLogIn: () => {
      dialogStore.closeAll();
      window.location.assign(APP_PATHS.login);
    },
  });
}

/** Sign out. Cached lists outlive their screens, so they go too: the next account must not see them. */
export async function endSession(dispatch: ThunkDispatch<unknown, unknown, UnknownAction>): Promise<void> {
  await clearAuthSession(dispatch);
  forgetEntries();
  dispatch(baseApi.util.resetApiState());
}
