import { captureException } from '@/shared/config/sentry';

const PROBE_BYTES = 64 * 1024;
const ATTEMPTS = 3;
const RETRY_MS = 300;

/**
 * Cheap check (start and end of the file) that the phone really lets us read what was picked.
 * Tries again first: right after a pick, Android sometimes fails a read of a good file.
 */
export async function isFileReadable(file: Blob): Promise<boolean> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await file.slice(0, PROBE_BYTES).arrayBuffer();
      await file.slice(Math.max(0, file.size - PROBE_BYTES)).arrayBuffer();
      return true;
    } catch (err) {
      if (attempt === ATTEMPTS) {
        captureException(err, { feature: 'picked_file_read', file_type: file.type || null, file_size: file.size });
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS * attempt));
    }
  }
}
