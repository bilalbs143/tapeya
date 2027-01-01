import { beforeEach, expect, it, vi } from 'vitest';

const send = vi.hoisted(() => vi.fn());
const endExpiredSession = vi.hoisted(() => vi.fn());
vi.mock('@/shared/files', async (original) => ({ ...(await original<object>()), sendForm: send }));
vi.mock('@/shared/api/baseApi', () => ({ endExpiredSession }));
vi.mock('@/shared/store/store', () => ({ store: {} }));

import { uploadReelPartWithProgress } from './uploadReelPart';

const upload = () =>
  uploadReelPartWithProgress({
    reelId: 5,
    uploadId: 'u',
    partNumber: 2,
    file: new Blob(['part']),
    accessToken: 'token',
  });

beforeEach(() => {
  send.mockReset();
  endExpiredSession.mockReset();
});

it('sends the part with the upload it belongs to', async () => {
  send.mockResolvedValue({ data: {} });
  await upload();
  const { url, body, headers } = send.mock.calls[0]?.[0] as { url: string; body: FormData; headers: object };
  expect(url).toMatch(/\/reels\/5\/upload\/part$/);
  expect([body.get('upload_id'), body.get('part_number')]).toEqual(['u', '2']);
  expect(body.get('file')).toMatchObject({ name: 'part-2', size: 4 });
  expect(headers).toMatchObject({ Authorization: 'Bearer token' });
});

it('ends the session on a 401 only, and fails either way', async () => {
  send.mockResolvedValue({ error: { status: 503, data: null } });
  await expect(upload()).rejects.toMatchObject({ status: 503 });
  expect(endExpiredSession).not.toHaveBeenCalled();
  send.mockResolvedValue({ error: { status: 401, data: null } });
  await expect(upload()).rejects.toMatchObject({ status: 401 });
  expect(endExpiredSession).toHaveBeenCalledWith('token', {});
});
