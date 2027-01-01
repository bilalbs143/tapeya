import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const siteKeyRef = vi.hoisted(() => ({ value: undefined as string | undefined }));

vi.mock('@/shared/config/env', () => ({
  env: {
    get VITE_TURNSTILE_SITE_KEY() {
      return siteKeyRef.value;
    },
  },
}));

describe('getCaptchaToken', () => {
  beforeEach(() => {
    siteKeyRef.value = undefined;
    vi.resetModules();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    delete window.turnstile;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns undefined when site key is unset', async () => {
    const { getCaptchaToken } = await import('./turnstile');
    await expect(getCaptchaToken()).resolves.toBeUndefined();
  });

  it('rejects when the challenge times out', async () => {
    vi.useFakeTimers();
    siteKeyRef.value = 'test-site-key';

    window.turnstile = {
      render: (_el, options) => {
        void options;
        return 'widget-1';
      },
      execute: () => {
        /* never calls callback */
      },
      reset: () => {},
      remove: () => {},
    };

    const { getCaptchaToken } = await import('./turnstile');
    const pending = getCaptchaToken();
    const assertion = expect(pending).rejects.toThrow(/verify you're human/i);
    await vi.advanceTimersByTimeAsync(45_000);
    await assertion;
  });

  it('waits for a slow phone, and clears the widget only before a second check', async () => {
    vi.useFakeTimers();
    siteKeyRef.value = 'test-site-key';
    let pass: (token: string) => void = () => {};
    const reset = vi.fn();
    window.turnstile = {
      render: (_el, options) => {
        pass = options.callback;
        return 'widget-1';
      },
      execute: () => void setTimeout(() => pass('token'), 30_000),
      reset,
      remove: () => {},
    };

    const { getCaptchaToken } = await import('./turnstile');
    const first = getCaptchaToken();
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(first).resolves.toBe('token');
    expect(reset).not.toHaveBeenCalled();

    const second = getCaptchaToken();
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(second).resolves.toBe('token');
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('rejects when error-callback fires', async () => {
    siteKeyRef.value = 'test-site-key';

    window.turnstile = {
      render: (_el, options) => {
        queueMicrotask(() => options['error-callback']?.());
        return 'widget-1';
      },
      execute: () => {},
      reset: () => {},
      remove: () => {},
    };

    const { getCaptchaToken } = await import('./turnstile');
    await expect(getCaptchaToken()).rejects.toThrow(/verify you're human/i);
  });
});
