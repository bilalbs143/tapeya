import { useEffect } from 'react';
import { createRoutesFromChildren, matchRoutes, useLocation, useNavigationType } from 'react-router-dom';
import {
  captureException as sentryCaptureException,
  captureMessage as sentryCaptureMessage,
  init,
  reactRouterV7BrowserTracingIntegration,
  replayIntegration,
} from '@sentry/react';

import { env } from './env';

let initialized = false;

/** Deploy modes that may report to Sentry (excludes Vite DEV and Cap `local` builds). */
const SENTRY_MODES = new Set(['production', 'staging']);

/** Sentry SDK init — errors + tracing + replay (docs defaults). §3 */
export function initSentry(): void {
  if (initialized) return;
  if (!SENTRY_MODES.has(import.meta.env.MODE)) return;
  if (!env.VITE_SENTRY_DSN) return;

  initialized = true;

  const isProd = import.meta.env.MODE === 'production';

  init({
    dsn: env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    integrations: [
      reactRouterV7BrowserTracingIntegration({
        useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes,
      }),
      replayIntegration(),
    ],
    // Full traces on staging; lower in production.
    tracesSampleRate: isProd ? 0.1 : 1.0,
    tracePropagationTargets: [
      /^\//,
      /^https:\/\/api\.tapeya\.com\/api/,
      /^https:\/\/dev-api\.tapeya\.com\/api/,
      /^http:\/\/127\.0\.0\.1:8000\/api/,
    ],
    replaysSessionSampleRate: isProd ? 0.1 : 0,
    replaysOnErrorSampleRate: 1.0,
  });
}

export function captureException(error: unknown, context?: Record<string, unknown>): void {
  if (!initialized) {
    if (import.meta.env.DEV) console.error('[sentry]', error, context);
    return;
  }

  if (!env.VITE_SENTRY_DSN) return;

  sentryCaptureException(error, context ? { extra: context } : undefined);
}

/** Something worth counting that is not an error. `tags` can be filtered and charted in Sentry. */
export function captureMessage(
  message: string,
  { tags, extra }: { tags: Record<string, string | boolean>; extra?: Record<string, unknown> }
): void {
  if (!initialized) return;
  sentryCaptureMessage(message, { level: 'warning', tags, ...(extra ? { extra } : {}) });
}
