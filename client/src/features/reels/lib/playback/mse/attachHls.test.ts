// @vitest-environment jsdom
import type HlsType from 'hls.js';
import { describe, expect, it, vi } from 'vitest';

const handlers = vi.hoisted(() => new Map<string, (event: string, data: unknown) => void>());
vi.mock('hls.js', async (importOriginal) => {
  const { default: Real } = await importOriginal<{ default: typeof HlsType }>();
  class FakeHls {
    static Events = Real.Events;
    static ErrorTypes = Real.ErrorTypes;
    static isSupported = () => true;
    on(name: string, fn: (event: string, data: unknown) => void) {
      handlers.set(name, fn);
    }
    off() {}
    loadSource() {}
    attachMedia() {}
    destroy() {}
  }
  return { default: FakeHls };
});

import Hls from 'hls.js';

import { attachMseHls } from './attachHls';

const emit = (name: string, data: unknown = {}) => handlers.get(name)?.(name, data);

describe('attachMseHls downloadProgress', () => {
  it('moves with playlists and with segment bytes, and holds still when nothing arrives', () => {
    const handle = attachMseHls({
      video: document.createElement('video'),
      url: 'https://cdn.test/master.m3u8',
      role: 'active',
      onReady: vi.fn(),
      onFatal: vi.fn(),
      bindHls: vi.fn(),
    });
    const seen = [handle?.downloadProgress()];
    const next = () => {
      const value = handle?.downloadProgress();
      expect(seen).not.toContain(value);
      expect(handle?.downloadProgress()).toBe(value);
      seen.push(value);
    };

    emit(Hls.Events.MANIFEST_LOADED);
    next();
    emit(Hls.Events.LEVEL_LOADED);
    next();
    const frag: { stats: { loaded: number } } = { stats: { loaded: 0 } };
    emit(Hls.Events.FRAG_LOADING, { frag });
    // hls.js swaps in the loader's stats after FRAG_LOADING fires.
    frag.stats = { loaded: 40_000 };
    next();
    frag.stats.loaded = 90_000;
    next();
  });
});
