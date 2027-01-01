import { env } from '@/shared/config/env';

/**
 * Cloudflare Turnstile (invisible) for public auth.
 *
 * Dashboard hostnames: tapeya.com, dev.tapeya.com, and `localhost` (Cap uses
 * https://localhost after iosScheme/androidScheme — Turnstile needs http(s)).
 *
 * Returns undefined when VITE_TURNSTILE_SITE_KEY is unset (local / tests).
 */

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
/** Slow phones need well over 15 s; giving up early throws away a check that is about to pass. */
const CAPTCHA_TIMEOUT_MS = 45_000;

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      size: 'invisible';
      execution: 'execute';
      callback: (token: string) => void;
      'error-callback'?: () => void;
      'expired-callback'?: () => void;
    }
  ) => string;
  execute: (widgetId: string) => void;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;
let widgetId: string | null = null;
let containerEl: HTMLDivElement | null = null;
let pending: {
  resolve: (token: string) => void;
  reject: (err: Error) => void;
} | null = null;

function rejectPending(err: Error) {
  pending?.reject(err);
  pending = null;
}

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const fail = (err: Error) => {
      scriptPromise = null;
      reject(err);
    };

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => fail(new Error('Turnstile script failed to load.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => fail(new Error('Turnstile script failed to load.'));
    document.head.appendChild(script);
  });

  return scriptPromise;
}

function ensureWidget(siteKey: string): string {
  const api = window.turnstile;
  if (!api) throw new Error('Turnstile API unavailable.');

  if (widgetId && containerEl) return widgetId;

  containerEl = document.createElement('div');
  containerEl.setAttribute('aria-hidden', 'true');
  containerEl.style.display = 'none';
  document.body.appendChild(containerEl);

  widgetId = api.render(containerEl, {
    sitekey: siteKey,
    size: 'invisible',
    // Run only when asked. The default also starts on render, so the first check ran twice.
    execution: 'execute',
    callback: (token) => {
      pending?.resolve(token);
      pending = null;
    },
    'error-callback': () => {
      rejectPending(new Error("Couldn't verify you're human. Try again."));
    },
    'expired-callback': () => {
      rejectPending(new Error('CAPTCHA expired. Please try again.'));
    },
  });

  return widgetId;
}

/** Fresh Turnstile token for register / request-otp. Undefined when site key unset. */
export async function getCaptchaToken(): Promise<string | undefined> {
  const siteKey = env.VITE_TURNSTILE_SITE_KEY;
  if (!siteKey) return undefined;

  await loadScript();
  const api = window.turnstile;
  if (!api) throw new Error('Turnstile API unavailable.');

  const used = widgetId !== null;
  const id = ensureWidget(siteKey);

  return new Promise<string>((resolve, reject) => {
    if (pending) {
      rejectPending(new Error('CAPTCHA replaced by a newer attempt.'));
    }

    const timer = window.setTimeout(() => {
      rejectPending(new Error("Couldn't verify you're human. Try again."));
    }, CAPTCHA_TIMEOUT_MS);

    pending = {
      resolve: (token) => {
        window.clearTimeout(timer);
        resolve(token);
      },
      reject: (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    };

    try {
      // Only a used widget needs clearing before it can issue another token.
      if (used) api.reset(id);
      api.execute(id);
    } catch (err) {
      window.clearTimeout(timer);
      pending = null;
      reject(err instanceof Error ? err : new Error('CAPTCHA failed to start.'));
    }
  });
}
