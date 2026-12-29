import { BrowserRouter, Link, useLocation } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/live', () => ({ useHasLiveStreams: () => false }));

import { BottomNav } from './BottomNav';

function Screen() {
  const { pathname } = useLocation();
  return (
    <>
      <output aria-label="path">{pathname}</output>
      <Link to="/reels/5">Open Reel 5</Link>
      <Link to="/reels/7">Open Reel 7</Link>
      <BottomNav />
    </>
  );
}

const path = () => screen.getByLabelText('path').textContent;
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));

async function tap(name: string) {
  fireEvent.click(screen.getByRole('link', { name }));
  await settle();
}

async function back() {
  window.history.back();
  await settle();
}

describe('BottomNav', () => {
  beforeEach(() => {
    window.history.pushState(null, '', '/you');
    render(
      <BrowserRouter>
        <Screen />
      </BrowserRouter>
    );
  });

  it('does not leave closed reels behind for Back to reopen', async () => {
    await tap('Open Reel 5');
    await tap('Home');
    await tap('Open Reel 7');
    await tap('Shop');

    const seen: (string | null)[] = [];
    for (let i = 0; i < 2; i += 1) {
      await back();
      seen.push(path());
    }
    expect(seen).toEqual(['/', '/you']);
  });

  it('keeps ordinary tabs in history', async () => {
    await tap('Shop');
    await tap('Home');
    await back();
    expect(path()).toBe('/shop');
  });
});
