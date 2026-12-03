import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/renderWithProviders';

import { ScoringPad } from './ScoringPad';

function renderPad(props: { locked: boolean; undoWhileLocked?: boolean; canUndo?: boolean }) {
  const handlers = { onRuns: vi.fn(), onWicket: vi.fn(), onUndo: vi.fn() };
  renderWithProviders(
    <ScoringPad
      locked={props.locked}
      undoWhileLocked={props.undoWhileLocked}
      canUndo={props.canUndo ?? true}
      onRuns={handlers.onRuns}
      onExtra={vi.fn()}
      onWicket={handlers.onWicket}
      onOverflowAction={vi.fn()}
      onUndo={handlers.onUndo}
    />
  );
  return handlers;
}

describe('ScoringPad', () => {
  it('locks Undo with the rest of the pad by default', () => {
    renderPad({ locked: true });
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Wicket/ })).toBeDisabled();
  });

  it('keeps Undo live while scores are level, with the rest still locked', async () => {
    const user = userEvent.setup();
    const handlers = renderPad({ locked: true, undoWhileLocked: true });

    expect(screen.getByRole('button', { name: /Wicket/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'More Ball Outcomes' })).toBeDisabled();

    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo).toBeEnabled();
    await user.click(undo);
    expect(handlers.onUndo).toHaveBeenCalledOnce();
  });

  it('still respects canUndo when Undo may run while locked', () => {
    renderPad({ locked: true, undoWhileLocked: true, canUndo: false });
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });
});
