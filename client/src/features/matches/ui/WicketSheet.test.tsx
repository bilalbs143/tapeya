import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';

import { WicketSheet } from './WicketSheet';

type Props = Partial<React.ComponentProps<typeof WicketSheet>>;

function setup(props: Props = {}) {
  const onConfirm = vi.fn();
  renderWithProviders(
    <WicketSheet
      open
      onOpenChange={vi.fn()}
      freeHit={false}
      striker={{ id: 1, name: 'Asad' }}
      nonStriker={{ id: 2, name: 'Bilal' }}
      fielders={[{ id: 9, name: 'Fahad' }]}
      onConfirm={onConfirm}
      {...props}
    />
  );
  return { onConfirm, user: userEvent.setup() };
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });

describe('WicketSheet', () => {
  it.each([
    {
      fromExtra: 'wd' as const,
      allowed: ['Run Out', 'Stumped'],
      blocked: ['Bowled', 'Caught', 'LBW', 'Hit Ball Twice'],
    },
    { fromExtra: 'nb' as const, allowed: ['Run Out', 'Hit Ball Twice'], blocked: ['Bowled', 'Caught', 'Stumped'] },
  ])('offers only the dismissals allowed off a $fromExtra', async ({ fromExtra, allowed, blocked }) => {
    setup({ fromExtra });
    for (const name of allowed) expect(await button(name)).toBeEnabled();
    for (const name of blocked) expect(await button(name)).toBeDisabled();
  });

  it('credits the bowler only for dismissals that count as their wicket', async () => {
    const { user } = setup({ bowlerName: 'Golf' });
    await user.click(await button('Hit Ball Twice'));
    await user.click(await button(/^Continue/));
    expect(screen.queryByText(/Credited to/)).not.toBeInTheDocument();
    await user.click(await button('Back'));
    await user.click(await button('Bowled'));
    await user.click(await button(/^Continue/));
    expect(await screen.findByText('Credited to Golf')).toBeInTheDocument();
  });

  it('starts a run out off a wide at zero completed runs', async () => {
    const { onConfirm, user } = setup({ fromExtra: 'wd' });
    await user.click(await button('Run Out'));
    await user.click(await button(/^Continue/));
    await user.click(await button(/Fahad/));
    await user.click(await button('Record the Wicket'));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ isWide: true, runoutExtraRuns: 0 }));
  });

  it('sends how the runs came and that the batters crossed on a run out', async () => {
    const { onConfirm, user } = setup();
    await user.click(await button('Run Out'));
    await user.click(await button(/^Continue/));
    await user.click(await button(/Fahad/));
    await user.click(await button('1'));
    await user.click(await button('Leg Bye'));
    await user.click(screen.getByRole('switch', { name: /Batters Had Crossed/ }));
    await user.click(await button('Record the Wicket'));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ runoutExtraRuns: 1, runoutRunType: 'leg_bye', battersCrossed: true })
    );
  });

  it('opens on who is leaving when a batter retires hurt', async () => {
    const { onConfirm, user } = setup({ preset: 'retired_hurt' });
    await user.click(await screen.findByRole('radio', { name: /Bilal/ }));
    await user.click(await button('Retire the Batter'));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ dismissalType: 'retired_hurt', outPlayerId: 2, dontCountBall: true })
    );
  });

  it('only asks whether the ball counts when that is in doubt', async () => {
    const { user } = setup();
    await user.click(await button('Bowled'));
    await user.click(await button(/^Continue/));
    expect(screen.queryByRole('switch', { name: /Count This Ball/ })).not.toBeInTheDocument();
  });
});
