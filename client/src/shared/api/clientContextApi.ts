import { baseApi } from '@/shared/api/baseApi';
import { unwrapMessage } from '@/shared/api/unwrap';
import type { Platform } from '@/shared/platform/platform';

/** Sparse client-context payload — region is detected server-side from the request. */
export type ClientContextInput = {
  platform?: Platform | undefined;
};

/** Generic PUT /client-context (platform, …). Region is detected server-side from the request IP. */
export const clientContextApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    updateClientContext: builder.mutation<string | undefined, ClientContextInput>({
      query: (body) => ({
        url: '/client-context',
        method: 'PUT',
        body,
      }),
      transformResponse: (raw: unknown) => unwrapMessage()(raw),
    }),
  }),
});

export const { useUpdateClientContextMutation } = clientContextApi;
