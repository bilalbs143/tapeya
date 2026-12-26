import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';

import { ScoringPad } from './ScoringPad';
import { ScoringPadExtrasSheets } from './ScoringPadExtrasSheets';
import { usePadExtrasFlow } from './usePadExtrasFlow';

function Pad({ submit }: { submit: () => void }) {
  const extras = usePadExtrasFlow({ submit, openWicket: vi.fn(), wagonWheelEnabled: false, strikerId: 1 });
  return (
    <>
      <ScoringPad
        canUndo
        onRuns={extras.onRuns}
        onExtra={extras.onExtra}
        onWicket={vi.fn()}
        onOverflowAction={extras.onOverflowAction}
        onUndo={vi.fn()}
      />
      <ScoringPadExtrasSheets extras={extras} submit={submit} strikerName={null} />
    </>
  );
}

describe('extras on the scoring pad', () => {
  it.each([
    { button: 'LB', title: 'Leg Bye', runs: '3', ball: { type: 'lb', runs: 3 } },
    { button: 'BYE', title: 'Bye', runs: '4', ball: { type: 'bye', runs: 4 } },
    { button: 'WD', title: 'Wide', runs: 'WB+2', ball: { type: 'wd', extraRuns: 2 } },
    { button: 'NB', title: 'No Ball', runs: 'NB+2', ball: { type: 'nb', runsOffBat: 2 } },
  ])('$button asks for the runs before saving', async ({ button, title, runs, ball }) => {
    const user = userEvent.setup();
    const submit = vi.fn();
    renderWithProviders(<Pad submit={submit} />);

    await user.click(await screen.findByText(new RegExp(`^${button}$`, 'i')));
    const dialog = await screen.findByRole('dialog', { name: title });
    expect(submit).not.toHaveBeenCalled();

    await user.click(await within(dialog).findByRole('button', { name: runs }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(ball));
  });

  it('saves nothing when cancelled', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    renderWithProviders(<Pad submit={submit} />);

    await user.click(await screen.findByText(/^LB$/i));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(submit).not.toHaveBeenCalled();
  });
});
