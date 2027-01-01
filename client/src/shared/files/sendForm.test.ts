import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sendForm, STALL_TIMEOUT_MS, toFormData } from './sendForm';

class FakeXhr {
  static last: FakeXhr;
  upload: Record<string, ((event?: unknown) => void) | undefined> = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  status = 0;
  responseText = '';
  headers: Record<string, string> = {};
  open = vi.fn();
  send = vi.fn();
  abort = vi.fn(() => this.onabort?.());
  constructor() {
    FakeXhr.last = this;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  reply(status: number, body: string) {
    this.status = status;
    this.responseText = body;
    this.onload?.();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const start = (extra: Partial<Parameters<typeof sendForm>[0]> = {}) => ({
  result: sendForm({ url: '/upload', body: new FormData(), headers: { Accept: 'application/json' }, ...extra }),
  xhr: FakeXhr.last,
});

describe('sendForm', () => {
  it('sends the form and returns the reply', async () => {
    const onProgress = vi.fn();
    const { result, xhr } = start({ onProgress });
    expect(xhr.open).toHaveBeenCalledWith('POST', '/upload');
    expect(xhr.headers).toEqual({ Accept: 'application/json' });
    xhr.upload.onprogress?.({ loaded: 7 });
    xhr.reply(200, '{"data":1}');
    expect(await result).toEqual({ data: { data: 1 } });
    expect(onProgress).toHaveBeenCalledWith(7);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    [422, '{"message":"Too big"}', { status: 422, data: { message: 'Too big' } }],
    [413, '<html>', { status: 413, data: null }],
    [0, '', { status: 'FETCH_ERROR', error: 'Network error' }],
    [200, '<html>', { status: 'PARSING_ERROR', originalStatus: 200, data: '<html>', error: 'Not JSON' }],
  ])('reports a %s reply the way RTK Query does', async (status, body, error) => {
    const { result, xhr } = start();
    xhr.reply(status, body);
    expect(await result).toEqual({ error });
  });

  it('reports a dropped connection', async () => {
    const { result, xhr } = start();
    xhr.onerror?.();
    expect(await result).toMatchObject({ error: { status: 'FETCH_ERROR' } });
  });

  it('stops when the caller cancels, also before it began', async () => {
    const abort = new AbortController();
    const { result, xhr } = start({ signal: abort.signal });
    abort.abort();
    expect(xhr.abort).toHaveBeenCalled();
    expect(await result).toMatchObject({ error: { status: 'FETCH_ERROR' } });
    expect(await start({ signal: abort.signal }).result).toMatchObject({ error: { status: 'FETCH_ERROR' } });
  });

  it('gives up on a dead connection, not on a slow one', async () => {
    const { result, xhr } = start();
    for (let i = 1; i <= 5; i += 1) {
      vi.advanceTimersByTime(STALL_TIMEOUT_MS - 5_000);
      xhr.upload.onprogress?.({ loaded: i });
    }
    expect(xhr.abort).not.toHaveBeenCalled();
    vi.advanceTimersByTime(STALL_TIMEOUT_MS + 5_000);
    expect(xhr.abort).toHaveBeenCalled();
    expect(await result).toMatchObject({ error: { status: 'TIMEOUT_ERROR' } });
  });

  it('does not count the time the phone kept the app paused', () => {
    const { xhr } = start();
    vi.advanceTimersByTime(5_000);
    vi.setSystemTime(Date.now() + 10 * STALL_TIMEOUT_MS);
    vi.advanceTimersByTime(5_000);
    expect(xhr.abort).not.toHaveBeenCalled();
  });
});

it('toFormData skips empty fields and repeats the name for a list', () => {
  const a = new File(['a'], 'a.jpg');
  const b = new File(['b'], 'b.jpg');
  const form = toFormData({ name: 'Bats', id: 3, parent: '', phone: undefined, gone: null, 'files[]': [a, b] });
  expect([...form.keys()]).toEqual(['name', 'id', 'parent', 'files[]', 'files[]']);
  expect(form.get('id')).toBe('3');
  expect(form.getAll('files[]')).toEqual([a, b]);
});
