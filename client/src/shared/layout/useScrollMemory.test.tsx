import { Route, Routes, useNavigate } from 'react-router-dom';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';

import { ShellScrollport } from './ShellScrollport';

function Links() {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate('/list')}>List</button>
      <button onClick={() => navigate('/post')}>Post</button>
      <button onClick={() => navigate(-1)}>Back</button>
    </>
  );
}

const TALL = 5000;
/** How far the content can scroll. Changing it is seen by the page only after `resize`. */
let max = TALL;
let resize = () => {};

beforeEach(() => {
  max = TALL;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    }
  );
});
afterEach(() => vi.unstubAllGlobals());

/** jsdom has no layout: give the scroller a browser's clamping. */
function open() {
  renderWithProviders(
    <ShellScrollport>
      <Links />
      <Routes>
        <Route path="*" element={null} />
      </Routes>
    </ShellScrollport>,
    { route: '/list' }
  );
  const el = document.querySelector<HTMLElement>('[data-shell-scrollport]');
  if (!el) throw new Error('no scroller');
  let top = 0;
  Object.defineProperty(el, 'scrollHeight', { get: () => max });
  Object.defineProperty(el, 'scrollTop', {
    get: () => Math.min(top, max),
    set: (next: number) => {
      top = Math.max(0, Math.min(next, max));
    },
  });
  return el;
}

function scrollTo(el: HTMLElement, top: number) {
  el.scrollTop = top;
  fireEvent.scroll(el);
}

const go = (name: string) => fireEvent.click(screen.getByText(name));

it('returns to the same offset every time, and opens a new screen at the top', () => {
  const el = open();
  for (const top of [900, 1400, 300]) {
    scrollTo(el, top);
    go('Post');
    expect(el.scrollTop).toBe(0);
    scrollTo(el, 50);
    go('Back');
    expect(el.scrollTop).toBe(top);
  }
  go('Post');
  go('List');
  expect(el.scrollTop).toBe(0);
});

it('waits for content to grow back, ignoring scroll events until it has arrived', () => {
  const el = open();
  scrollTo(el, 900);
  go('Post');
  max = 0;
  go('Back');
  expect(el.scrollTop).toBe(0);

  max = 400;
  act(resize);
  fireEvent.scroll(el);
  expect(el.scrollTop).toBe(400);

  // Tall enough now, but a scroll event left from the clamp comes in before the resize does.
  max = TALL;
  fireEvent.scroll(el);
  act(resize);
  expect(el.scrollTop).toBe(900);

  // A rail above loads late.
  el.scrollTop = 850;
  act(resize);
  expect(el.scrollTop).toBe(900);
});

it('gives way to a scroll, but not to a tap', () => {
  const el = open();
  scrollTo(el, 900);
  go('Post');
  go('Back');
  fireEvent.pointerDown(el);
  fireEvent.keyDown(el);
  el.scrollTop = 850;
  act(resize);
  expect(el.scrollTop).toBe(900);

  scrollTo(el, 0); // Home tapped again.
  act(resize);
  expect(el.scrollTop).toBe(0);
  go('Post');
  go('Back');
  expect(el.scrollTop).toBe(0);
});

it('lets the user scroll a list that is still too short', () => {
  const el = open();
  scrollTo(el, 900);
  go('Post');
  max = 400;
  go('Back');
  fireEvent.wheel(el);
  scrollTo(el, 200);
  max = TALL;
  act(resize);
  expect(el.scrollTop).toBe(200);
});
