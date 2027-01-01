import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';

type FormField = string | number | File | readonly File[] | null | undefined;

/** Empty fields are left out; a list is sent as one entry per file. */
export function toFormData(fields: Record<string, FormField>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (value == null) continue;
    if (value instanceof File) form.append(name, value);
    else if (typeof value === 'object') value.forEach((file) => form.append(name, file));
    else form.append(name, String(value));
  }
  return form;
}

type SendFormOptions = {
  url: string;
  body: FormData;
  headers: Record<string, string>;
  method?: string | undefined;
  signal?: AbortSignal | undefined;
  onProgress?: ((sentBytes: number) => void) | undefined;
};

/** The shape RTK Query expects from a base query. */
export type SendFormResult = { data: unknown; error?: undefined } | { error: FetchBaseQueryError; data?: undefined };

/** Give up when nothing moves for this long. A slow upload that still moves is never cut off. */
export const STALL_TIMEOUT_MS = 60_000;
const STALL_CHECK_MS = 5_000;

/**
 * Sends every file upload. XMLHttpRequest, because `fetch` reports no progress and waits for ever on a dead
 * connection. Never retries by itself: a lost reply does not mean the server did nothing.
 */
export function sendForm(options: SendFormOptions): Promise<SendFormResult> {
  const { url, body, headers, method = 'POST', signal, onProgress } = options;
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let lastActivity = Date.now();
    let lastCheck = lastActivity;

    const finish = (result: SendFormResult) => {
      clearInterval(stallTimer);
      signal?.removeEventListener('abort', abort);
      resolve(result);
    };
    const fail = (status: 'FETCH_ERROR' | 'TIMEOUT_ERROR', error: string) => finish({ error: { status, error } });
    const abort = () => xhr.abort();

    const stallTimer = setInterval(() => {
      const now = Date.now();
      // The phone paused us (app in the background): that time says nothing about the connection.
      if (now - lastCheck > STALL_CHECK_MS * 3) lastActivity = now;
      lastCheck = now;
      if (now - lastActivity < STALL_TIMEOUT_MS) return;
      // First, because abort() reports itself at once.
      fail('TIMEOUT_ERROR', 'Upload stalled');
      xhr.abort();
    }, STALL_CHECK_MS);

    xhr.upload.onprogress = (event) => {
      lastActivity = Date.now();
      onProgress?.(event.loaded);
    };
    // All sent; from here we wait for the reply.
    xhr.upload.onload = () => {
      lastActivity = Date.now();
    };
    xhr.onload = () => finish(readReply(xhr));
    xhr.onerror = () => fail('FETCH_ERROR', 'Network error');
    xhr.onabort = () => fail('FETCH_ERROR', 'Upload aborted');

    xhr.open(method, url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    signal?.addEventListener('abort', abort);
    xhr.send(body);
    if (signal?.aborted) abort();
  });
}

function readReply({ status, responseText }: XMLHttpRequest): SendFormResult {
  // A dropped connection on some WebViews.
  if (status === 0) return { error: { status: 'FETCH_ERROR', error: 'Network error' } };
  let data: unknown = null;
  try {
    data = responseText ? JSON.parse(responseText) : null;
  } catch {
    // Not from our API: a proxy's "request too large" or "bad gateway" page.
    if (status < 300) {
      return { error: { status: 'PARSING_ERROR', originalStatus: status, data: responseText, error: 'Not JSON' } };
    }
  }
  return status >= 200 && status < 300 ? { data } : { error: { status, data } };
}
