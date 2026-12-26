import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';
import { server } from '@/test/server';

import { ActiveBreakCard } from './ActiveBreakCard';

const activeBreak = { id: 7, label: 'Rain Stopped Play', startedAt: null };

describe('ActiveBreakCard', () => {
  it('ends the break it shows', async () => {
    let ended: string | null = null;
    server.use(
      http.patch('*/matches/:id/breaks/:breakId', ({ params }) => {
        ended = `${String(params.id)}/${String(params.breakId)}`;
        return HttpResponse.json({ success: true, type: 'SUCCESS', message: 'Break ended.', data: {} });
      })
    );
    renderWithProviders(<ActiveBreakCard matchId={3} activeBreak={activeBreak} canOperate />);
    expect(screen.getByText('Rain Stopped Play')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'End Break' }));
    await waitFor(() => expect(ended).toBe('3/7'));
  });

  it('gives viewers no way to end it', () => {
    renderWithProviders(<ActiveBreakCard matchId={3} activeBreak={activeBreak} canOperate={false} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
