// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ problem: vi.fn<() => Promise<'camera_denied' | 'no_app' | null>>() }));
vi.mock('@/shared/native/filePicker', () => ({ takePickProblem: native.problem }));
vi.mock('@/shared/config/sentry', () => ({ captureException: vi.fn() }));

import { FILE_RULES } from './fileRules';
import { pickFiles } from './pickFiles';

const jpg = (name = 'a.jpg') => new File(['photo'], name, { type: 'image/jpeg' });
const inputs = () => document.querySelectorAll<HTMLInputElement>('input[type=file]');

function openInput(): HTMLInputElement {
  const [input] = inputs();
  if (!input) throw new Error('No picker is open');
  return input;
}

function choose(files: File[]) {
  const input = openInput();
  Object.defineProperty(input, 'files', { value: files });
  input.dispatchEvent(new Event('change'));
}

beforeEach(() => native.problem.mockReset().mockResolvedValue(null));
afterEach(() => vi.restoreAllMocks());

it('opens the picker at once, inside the tap, with what the rule accepts', () => {
  const click = vi.spyOn(HTMLInputElement.prototype, 'click');
  void pickFiles(FILE_RULES.productPhotos);
  expect(click).toHaveBeenCalledOnce();
  expect(openInput()).toMatchObject({ accept: 'image/jpeg,image/png,image/webp', multiple: true });
  choose([]);
});

it('hands over the picked files and leaves nothing behind', async () => {
  const pick = pickFiles(FILE_RULES.productPhotos);
  const files = [jpg('a.jpg'), jpg('b.jpg')];
  choose(files);
  expect(await pick).toEqual({ files, problem: null });
  expect(inputs()).toHaveLength(0);
});

it('refuses the whole pick when one file breaks the rule', async () => {
  const pick = pickFiles(FILE_RULES.productPhotos);
  choose([jpg(), new File(['x'], 'a.pdf', { type: 'application/pdf' })]);
  expect(await pick).toMatchObject({ files: [], problem: { code: 'wrong_type', message: 'Use JPG, PNG or WebP.' } });
});

it('refuses a file the phone will not let us read', async () => {
  const pick = pickFiles(FILE_RULES.photo);
  const broken = jpg();
  vi.spyOn(broken, 'slice').mockReturnValue({
    arrayBuffer: () => Promise.reject(new DOMException('changed', 'NotReadableError')),
  } as unknown as Blob);
  choose([broken]);
  expect(await pick).toMatchObject({ files: [], problem: { code: 'unreadable' } });
});

it('reads again when the phone fails the first read of a good file', async () => {
  const pick = pickFiles(FILE_RULES.photo);
  const slow = jpg();
  vi.spyOn(slow, 'slice').mockReturnValueOnce({
    arrayBuffer: () => Promise.reject(new DOMException('not yet', 'NotReadableError')),
  } as unknown as Blob);
  choose([slow]);
  expect(await pick).toEqual({ files: [slow], problem: null });
});

it('refuses an empty file', async () => {
  const pick = pickFiles(FILE_RULES.photo);
  choose([new File([], 'a.jpg', { type: 'image/jpeg' })]);
  expect(await pick).toMatchObject({ files: [], problem: { code: 'empty' } });
});

it('tells closing the picker apart from a refused camera', async () => {
  const closed = pickFiles(FILE_RULES.photo);
  openInput().dispatchEvent(new Event('cancel'));
  expect(await closed).toEqual({ files: [], problem: null });

  native.problem.mockResolvedValue('camera_denied');
  const denied = pickFiles(FILE_RULES.photo);
  openInput().dispatchEvent(new Event('cancel'));
  expect(await denied).toMatchObject({ files: [], problem: { code: 'camera_denied' } });
});

it('lets a second tap take over from a picker that never answered', async () => {
  const first = pickFiles(FILE_RULES.photo);
  const second = pickFiles(FILE_RULES.photo);
  expect(await first).toEqual({ files: [], problem: null });
  expect(inputs()).toHaveLength(1);
  choose([jpg()]);
  expect((await second).files).toHaveLength(1);
});

it('accepts the same file again in a later pick', async () => {
  for (let i = 0; i < 2; i += 1) {
    const pick = pickFiles(FILE_RULES.photo);
    choose([jpg()]);
    expect((await pick).files).toHaveLength(1);
  }
});
