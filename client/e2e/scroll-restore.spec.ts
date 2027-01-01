import { expect, type Locator, type Page, test } from '@playwright/test';

const PAGE = 10;
const TOTAL = 40;
const BASE = 100;
/** Written by the signed-in user, so its page offers Delete. */
const OWN = 131;

const aisha = { id: 7, name: 'Aisha Khan', nickname: 'aisha', avatar_url: null, is_official: false };

const wire = (id: number, type: 'text' | 'video') => ({
  id,
  type,
  status: type === 'video' ? 'ready' : 'published',
  visibility: 'public',
  caption: `Clip ${id}`,
  title: null,
  body: `Post ${id}. ${'A long over. '.repeat(20)}`,
  background_id: null,
  duration_ms: 20000,
  cover_url: null,
  media: [],
  playback: null,
  repost_of: null,
  counts: { likes: 1, comments: 0, views: 0, saves: 0, shares: 0, reposts: 0 },
  viewer: { liked: false, saved: false, following_creator: false },
  creator: aisha,
  hashtags: [],
  published_at: '2026-09-01T10:00:00+00:00',
  created_at: '2026-09-01T10:00:00+00:00',
});

const me = {
  id: 1,
  name: 'Test User',
  nickname: 'testuser',
  avatar_url: null,
  email: null,
  phone: '+923001234567',
  is_official: false,
};

const fan = (id: number) => ({
  id,
  name: `Fan ${id}`,
  nickname: `fan${id}`,
  avatar_url: null,
  is_official: false,
  followers_count: 1,
  is_following: false,
  subtitle: 'Batter',
});

const rail = <T>(make: (id: number) => T) => [1, 2, 3, 4].map(make);

/** The home rails that sit between the first posts. */
const RAILS: Record<string, unknown> = {
  '/shop/products': rail((id) => ({ id, name: `Bat ${id}`, slug: `bat-${id}`, price: 100 })),
  '/highlights': rail((id) => ({ id, title: `Highlight ${id}`, thumbnail: null, video_url: null })),
  '/users/suggestions': rail(fan),
};

/** Signs in with a made-up session and answers the whole API. Every fifth post in the feed is a reel. Returns the list requests made. */
async function mockApi(page: Page) {
  const requests: string[] = [];
  await page.addInitScript(() =>
    localStorage.setItem('CapacitorStorage.auth.session', JSON.stringify({ accessToken: 'test-token', userId: 1 }))
  );
  await page.route(/\/api\/v1\//, async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split('/api/v1')[1] ?? '';
    const json = (data: unknown) => route.fulfill({ json: { data, type: 'SUCCESS' } });
    if (/^\/(feed|feed\/following|feed\/saved|reels\/feed|users\/7\/(reels|followers))$/.test(path)) {
      // Like the server: `after` starts the reels feed right after that reel.
      const after = Number(url.searchParams.get('after') ?? BASE - 1);
      const from = Number(url.searchParams.get('cursor') ?? after + 1 - BASE);
      requests.push(`${path}@${from}`);
      const video = !path.startsWith('/feed');
      const items = Array.from({ length: PAGE }, (_, i) => BASE + from + i).map((id) =>
        path.endsWith('/followers') ? fan(id) : wire(id, video || id % 5 === 4 ? 'video' : 'text')
      );
      const next = from + PAGE < TOTAL ? String(from + PAGE) : null;
      return json({ items, next_cursor: next, prev_cursor: null, has_more: next != null, per_page: PAGE });
    }
    if (path === '/me') return json(me);
    if (path in RAILS) return json(RAILS[path]);
    const profile = /^\/users\/(\d+)\/profile$/.exec(path);
    if (profile) return json({ ...aisha, id: Number(profile[1]) });
    if (path === '/users/lookup') return json([aisha]);
    const action = /^\/posts\/(\d+)\/(comments|repost|save)$/.exec(path);
    if (action?.[2] === 'comments') {
      return route.request().method() === 'POST'
        ? json({ id: 1, body: 'Shot!', user: me })
        : json({ items: [], current_page: 1, last_page: 1, total: 0 });
    }
    if (action?.[2] === 'repost') return json(wire(900, 'text'));
    if (action?.[2] === 'save') return json({ saved: true, saves_count: 1 });
    if (route.request().method() === 'DELETE') return route.fulfill({ json: { message: 'Deleted.', type: 'SUCCESS' } });
    const single = /^\/(posts|reels)\/(\d+)$/.exec(path);
    if (single) {
      const id = Number(single[2]);
      const post = wire(id, single[1] === 'reels' ? 'video' : 'text');
      return json(id === OWN ? { ...post, creator: { ...aisha, id: 1 } } : post);
    }
    return route.fulfill({ status: 404, json: { message: 'Not found.', type: 'NOT_FOUND' } });
  });
  return requests;
}

const shellTop = (page: Page) => page.locator('[data-shell-scrollport]').evaluate((el) => Math.round(el.scrollTop));

async function scrollToPost(page: Page, id: number) {
  const post = page.getByText(new RegExp(`^Post ${id}\\.`));
  await expect(async () => {
    await page.locator('[data-shell-scrollport]').hover();
    await page.mouse.wheel(0, 1500);
    await expect(post).toBeAttached({ timeout: 300 });
  }).toPass({ timeout: 10_000 });
  await post.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
  return post;
}

test.use({ viewport: { width: 390, height: 844 } });

test('Back from a post returns to the same place in the feed, repeatedly', async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto('/');
  for (const id of [111, 122, 133]) {
    const post = await scrollToPost(page, id);
    const top = await shellTop(page);
    expect(top).toBeGreaterThan(1000);
    const before = requests.length;
    await post.click();
    await expect(page).toHaveURL(new RegExp(`/feed/${id}$`));
    await expect(page.getByRole('tab', { name: 'Following' })).toHaveCount(0);
    if (id === 122) await page.goBack();
    else await page.getByRole('button', { name: /back/i }).first().click();
    await expect(page).toHaveURL(/\/$/);
    await expect(post).toBeInViewport();
    await expect.poll(() => shellTop(page)).toBe(top);
    await page.waitForTimeout(700);
    expect(await shellTop(page)).toBe(top);
    // The pages already loaded were kept: page one is not asked for again.
    expect(requests.slice(before).filter((r) => r === '/feed@0')).toEqual([]);
  }
});

/** The post after `post` is a reel; its comment button opens the player. */
async function openReelBelow(page: Page, post: Locator, reelId: number) {
  await post
    .locator('xpath=ancestor::article/parent::div/following-sibling::div[1]')
    .getByRole('button', { name: 'Comment' })
    .evaluate((el: HTMLElement) => el.click());
  await expect(page).toHaveURL(new RegExp(`/reels/${reelId}`));
}

test('Back from a reel returns to the same place in the feed', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  for (const id of [113, 123]) {
    const post = await scrollToPost(page, id);
    const top = await shellTop(page);
    await openReelBelow(page, post, id + 1);
    await expect(page.locator('[data-index]').first()).toBeVisible();
    await page.goBack();
    await expect.poll(() => shellTop(page)).toBe(top);
  }
});

const reelScroller = (page: Page) => page.locator('[data-scroll-to-top].snap-y');

const shownReel = (page: Page) =>
  reelScroller(page).evaluate((el) => {
    const slide = el.children[Math.round(el.scrollTop / el.clientHeight)];
    return Number(/Clip (\d{3})/.exec(slide?.textContent ?? '')?.[1]);
  });

/** Snap to the next reel and return its id. */
async function swipe(page: Page) {
  await reelScroller(page).evaluate((el) => el.scrollBy({ top: el.clientHeight }));
  await page.waitForTimeout(400);
  return shownReel(page);
}

test('a reel opened from deep in the feed is followed by the next one, and Back keeps the place', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  const opened = 114;
  await openReelBelow(page, await scrollToPost(page, opened - 1), opened);
  await expect.poll(() => shownReel(page)).toBe(opened);
  for (let id = opened + 1; id <= opened + 12; id += 1) expect(await swipe(page)).toBe(id);

  // Another reel opened while the player is showing: from that one, not from the old place.
  await page.evaluate(() => {
    history.pushState({ idx: 9, key: 'other' }, '', '/reels/112');
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  });
  await expect.poll(() => shownReel(page)).toBe(112);
  expect(await swipe(page)).toBe(113);

  await page.goBack();
  await expect.poll(() => shownReel(page)).toBe(opened + 12);
});

test('Back from a profile returns to the same reel, repeatedly', async ({ page }) => {
  await mockApi(page);
  await page.goto('/reels');
  const scroller = page.locator('[data-index="0"]').locator('..');
  const active = () => scroller.evaluate((el) => Math.round(el.scrollTop / el.clientHeight));
  for (const index of [3, 6, 12]) {
    await expect(async () => {
      await page.keyboard.press('ArrowDown');
      await page.waitForTimeout(500);
      expect(await active()).toBe(index);
    }).toPass({ timeout: 20_000 });
    await page.locator(`[data-index="${index}"]`).getByRole('link', { name: /aisha/i }).first().click();
    await expect(page).not.toHaveURL(/\/reels$/);
    await expect(page.locator('[data-index]')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/reels$/);
    await expect.poll(active).toBe(index);
    await page.waitForTimeout(700);
    expect(await active()).toBe(index);
  }
});

test('Back keeps the open tab, and opening Home again starts at the top', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  const following = page.getByRole('tab', { name: 'Following' });
  await following.click();
  const post = await scrollToPost(page, 112);
  const top = await shellTop(page);
  await post.click();
  await expect(page).toHaveURL(/\/feed\/112$/);
  await expect(following).toHaveCount(0);
  await page.goBack();
  await expect(following).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => shellTop(page)).toBe(top);

  await post.click();
  await expect(page).toHaveURL(/\/feed\/112$/);
  await expect(following).toHaveCount(0);
  await page.getByRole('link', { name: 'Home' }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => shellTop(page)).toBe(0);
});

/** Opens a post and waits until the feed is gone; Back before that would test nothing. */
async function openPost(page: Page, post: ReturnType<Page['locator']>) {
  await post.click();
  await expect(page).toHaveURL(/\/feed\/\d+$/);
  await expect(page.getByRole('tab', { name: 'Following' })).toHaveCount(0);
}

test('commenting, reposting and deleting on a post keep the place in the feed', async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto('/');
  await expect(page.getByText('Highlight 1').first()).toBeAttached();
  const actions: [number, () => Promise<void>][] = [
    [
      111,
      async () => {
        await page.getByPlaceholder(/comment/i).fill('Shot!');
        await page.getByPlaceholder(/comment/i).press('Enter');
        await expect(page.getByPlaceholder(/comment/i)).toHaveValue('');
      },
    ],
    [
      122,
      async () => {
        await page.getByRole('button', { name: 'Repost' }).click();
        await expect(page.getByText('Reposted', { exact: true })).toBeVisible();
      },
    ],
  ];
  for (const [id, act] of actions) {
    const post = await scrollToPost(page, id);
    const top = await shellTop(page);
    const before = requests.length;
    await openPost(page, post);
    await act();
    await page.waitForTimeout(500);
    await page.goBack();
    await expect(post).toBeInViewport();
    await expect.poll(() => shellTop(page)).toBe(top);
    expect(requests.slice(before)).not.toContain('/feed@0');
  }

  const own = await scrollToPost(page, OWN);
  const top = await shellTop(page);
  const before = requests.length;
  await openPost(page, own);
  await page.getByRole('button', { name: 'Post Options' }).click();
  await page.getByRole('menuitem', { name: 'Delete Post' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(own).toHaveCount(0);
  await expect.poll(() => shellTop(page)).toBe(top);
  expect(requests.slice(before)).not.toContain('/feed@0');
});

test('a list that has to reload still comes back to the same place', async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Saved' }).click();
  const post = await scrollToPost(page, 122);
  const top = await shellTop(page);
  const before = requests.length;
  await openPost(page, post);
  // Saving changes what this tab holds, so its pages are dropped on purpose.
  await page.getByRole('button', { name: 'Save Post' }).click();
  await expect(page.getByRole('button', { name: 'Unsave Post' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.goBack();
  await expect.poll(() => shellTop(page)).toBe(top);
  await expect(post).toBeInViewport();
  expect(requests.slice(before)).toContain('/feed/saved@0');
});

const pageTop = (page: Page) => page.locator('[data-page-scroll]').evaluate((el) => Math.round(el.scrollTop));

/** Scrolls a docked page until `text` or `href` has loaded, and returns the offset. */
async function scrollDockTo(page: Page, target: ReturnType<Page['locator']>) {
  await expect(async () => {
    await page.locator('[data-page-scroll]').hover();
    await page.mouse.wheel(0, 1200);
    await expect(target).toBeAttached({ timeout: 300 });
  }).toPass({ timeout: 10_000 });
  await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
  return pageTop(page);
}

test('Back to a profile keeps the place in its reel grid', async ({ page }) => {
  await mockApi(page);
  await page.goto('/users/7');
  for (const id of [118, 133]) {
    const tile = page.locator(`[data-page-scroll] a[href*="/reels/${id}"]`);
    const top = await scrollDockTo(page, tile);
    expect(top).toBeGreaterThan(200);
    await tile.click();
    await expect(page.locator('[data-index]').first()).toBeVisible();
    await page.goBack();
    await expect.poll(() => pageTop(page)).toBe(top);
    await expect(tile).toBeInViewport();
  }
});

test('Back to a followers list keeps its loaded pages', async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto('/users/7/followers');
  for (const id of [118, 133]) {
    const row = page.getByText(`Fan ${id}`, { exact: true });
    const top = await scrollDockTo(page, row);
    const before = requests.length;
    await row.click();
    await expect(row).toHaveCount(0);
    await page.goBack();
    await expect.poll(() => pageTop(page)).toBe(top);
    await expect(row).toBeInViewport();
    expect(requests.slice(before)).not.toContain('/users/7/followers@0');
  }
});

test.describe('wide screen', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('Back from a profile returns to the same reel', async ({ page }) => {
    await mockApi(page);
    await page.goto('/reels');
    await expect(page.getByText('Clip 100').first()).toBeVisible();
    for (const id of [102, 104]) {
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByText(`Clip ${id}`).first()).toBeVisible();
      await page.getByRole('link', { name: /aisha/i }).first().click();
      await expect(page).not.toHaveURL(/\/reels$/);
      await expect(page.getByText(`Clip ${id}`)).toHaveCount(0);
      await page.goBack();
      await expect(page.getByText(`Clip ${id}`).first()).toBeVisible();
    }
  });
});
