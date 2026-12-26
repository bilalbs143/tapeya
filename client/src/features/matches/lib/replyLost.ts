import { getHttpStatus, isNetworkError } from '@/shared/api/errors';

/** HTTP status, including when a gateway answered with an HTML page instead of JSON. */
function statusOf(error: unknown): number {
  const original = (error as { originalStatus?: unknown } | null)?.originalStatus;
  return getHttpStatus(error) ?? (typeof original === 'number' ? original : 0);
}

/** No answer from the app server, so the ball may or may not be saved. Resending with the same key is safe. */
export function isReplyLost(error: unknown): boolean {
  return isNetworkError(error) || [502, 503, 504].includes(statusOf(error));
}

/**
 * Send a ball; after a 500, send it once more. The server may have saved the ball before it failed,
 * and with the same key the second try returns that ball instead of adding another.
 */
export async function sendBall<T>(send: () => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (error) {
    if (statusOf(error) !== 500) throw error;
    return send();
  }
}
