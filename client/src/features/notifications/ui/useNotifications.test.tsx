import { Route, Routes, useNavigate } from 'react-router-dom';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';

import { env } from '@/shared/config/env';

import { renderWithProviders } from '@/test/renderWithProviders';
import { server } from '@/test/server';

import { useNotifications } from './useNotifications';

function List() {
  const { items, hasOlder, loadOlder, handleOpen } = useNotifications();
  return (
    <>
      {items.map((n) => (
        <button key={n.id} onClick={() => void handleOpen(n)}>
          {n.id} {n.unread ? 'unread' : 'read'}
        </button>
      ))}
      {hasOlder ? <button onClick={() => void loadOlder()}>Older</button> : null}
    </>
  );
}

function Post() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Back</button>;
}

it('keeps older notifications on Back, with the opened one read', async () => {
  server.use(
    http.get(`${env.VITE_API_URL}/notifications`, ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page'));
      return HttpResponse.json({
        data: [
          {
            id: `n${page}`,
            type: 'post_liked',
            data: { message: 'liked your post.', actor_name: 'Sara Ali', deep_link: '/feed/8' },
            read_at: null,
            created_at: '2026-09-01T10:00:00+00:00',
          },
        ],
        meta: { current_page: page, last_page: 2, per_page: 1, total: 2, unread_count: 2 },
        type: 'SUCCESS',
      });
    }),
    http.patch(`${env.VITE_API_URL}/notifications/:id/read`, () =>
      HttpResponse.json({ message: 'ok', type: 'SUCCESS' })
    )
  );
  renderWithProviders(
    <Routes>
      <Route path="/notifications" element={<List />} />
      <Route path="*" element={<Post />} />
    </Routes>,
    { route: '/notifications' }
  );
  fireEvent.click(await screen.findByText('Older'));
  fireEvent.click(await screen.findByText('n2 unread'));
  fireEvent.click(await screen.findByText('Back'));
  await waitFor(() => expect(screen.getByText('n2 read')).toBeInTheDocument());
  expect(screen.getByText('n1 unread')).toBeInTheDocument();
});
