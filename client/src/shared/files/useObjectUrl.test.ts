// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useObjectUrl } from './useObjectUrl';

it('frees each preview when the file changes and when the screen closes', () => {
  let n = 0;
  const create = vi.fn(() => `blob:${(n += 1)}`);
  const revoke = vi.fn();
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });

  const a = new Blob(['a']);
  const view = renderHook(({ file }: { file: Blob | null }) => useObjectUrl(file), { initialProps: { file: a } });
  const first = view.result.current;
  view.rerender({ file: a });
  expect(view.result.current).toBe(first);
  expect(revoke).not.toHaveBeenCalled();

  view.rerender({ file: new Blob(['b']) });
  expect(revoke).toHaveBeenCalledWith(first);
  expect(view.result.current).not.toBe(first);

  view.unmount();
  expect(revoke).toHaveBeenCalledWith(view.result.current);
  expect(revoke).toHaveBeenCalledTimes(create.mock.calls.length);
});
