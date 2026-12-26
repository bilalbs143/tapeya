import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ScoringFixture } from '../model/scoringFixture';
import type { ScoringSession } from '../model/scoringSession';
import { clearQueuedBalls, enqueueBall, listQueuedBalls } from './ballQueueStorage';
import type { StoreBallPayload } from './storeBallPayload';
import { undoLastScoredBall } from './undoLastScoredBall';
import { useOfflineBallQueue } from './useOfflineBallQueue';
import { useStoreBallSubmit } from './useStoreBallSubmit';

const MATCH = 42;
const session = {
  inningsId: 9,
  striker: { id: 1 },
  nonStriker: { id: 2 },
  bowler: { id: 3 },
} as unknown as ScoringSession;
const saved = { ball: { is_wicket: false } };
const lost = { status: 'FETCH_ERROR', error: 'Failed to fetch' };

type Arg = { payload: StoreBallPayload };

/** A server double: each call answers with the next reply. */
function server(...replies: { ok?: unknown; error?: unknown }[]) {
  const sent: StoreBallPayload[] = [];
  const store = vi.fn((arg: Arg) => {
    sent.push(arg.payload);
    const reply = replies.shift() ?? { ok: saved };
    return { unwrap: () => (reply.error ? Promise.reject(reply.error) : Promise.resolve(reply.ok)) };
  });
  return { sent, store };
}

function desk(store: ReturnType<typeof server>['store']) {
  const savingRef = { current: false };
  return renderHook(() => {
    const queue = useOfflineBallQueue(MATCH, store);
    const submit = useStoreBallSubmit({
      matchId: MATCH,
      session,
      fixture: {} as ScoringFixture,
      queueConflict: queue.conflict,
      savingRef,
      storeBall: store as never,
      enqueueBall: queue.enqueue,
      onWicketSummary: vi.fn(),
    });
    return { queue, submit };
  });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  clearQueuedBalls(MATCH);
  vi.useRealTimers();
});

describe('resending balls', () => {
  it.each([
    lost,
    { status: 504, data: '' },
    { status: 'PARSING_ERROR', originalStatus: 502, data: '<html>', error: 'Unexpected token' },
  ])('resends with the same key when no answer comes back', async (error) => {
    const { sent, store } = server({ error });
    const { result } = desk(store);
    await act(() => result.current.submit({ type: 'runs', runs: 4 }));
    expect(listQueuedBalls(MATCH)).toHaveLength(1);

    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(sent).toHaveLength(2);
    expect(sent[0]?.client_key).toBeTruthy();
    expect(sent[1]?.client_key).toBe(sent[0]?.client_key);
    expect(listQueuedBalls(MATCH)).toHaveLength(0);
  });

  it('sends once more with the same key after a 500, without queueing', async () => {
    const { sent, store } = server({ error: { status: 500, data: null } });
    const { result } = desk(store);
    await act(() => result.current.submit({ type: 'runs', runs: 4 }));
    expect(sent).toHaveLength(2);
    expect(sent[1]?.client_key).toBe(sent[0]?.client_key);
    expect(listQueuedBalls(MATCH)).toHaveLength(0);
  });

  it('drops a waiting ball that another scorer has deleted', async () => {
    const { store } = server({ error: lost }, { ok: { ball: null } });
    const { result } = desk(store);
    await act(() => result.current.submit({ type: 'runs', runs: 4 }));
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(listQueuedBalls(MATCH)).toHaveLength(0);
    expect(result.current.queue.conflict).toBe(false);
  });

  it('keeps the order: a new ball waits behind the one still being sent', async () => {
    const { sent, store } = server({ error: lost });
    const { result } = desk(store);
    await act(() => result.current.submit({ type: 'runs', runs: 4 }));
    await act(() => result.current.submit({ type: 'runs', runs: 1 }));
    expect(sent).toHaveLength(1);

    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(sent.map((p) => p.runs_off_bat)).toEqual([4, 4, 1]);
    expect(sent[2]?.client_key).not.toBe(sent[0]?.client_key);
  });

  it('gives balls queued by an older app version a steady key', async () => {
    const { sent, store } = server({ error: lost });
    enqueueBall({ id: 'old-ball', matchId: MATCH, inningsId: 9, payload: { runs_off_bat: 2 } as StoreBallPayload });
    desk(store);
    await act(() => vi.advanceTimersByTimeAsync(4100));
    expect(sent.map((p) => p.client_key)).toEqual(['old-ball', 'old-ball']);
  });

  it('does not undo while balls are waiting', async () => {
    enqueueBall({ matchId: MATCH, inningsId: 9, payload: {} as StoreBallPayload });
    const deleteLastBall = vi.fn();
    await undoLastScoredBall({ matchId: MATCH, inningsId: 9, savingRef: { current: false }, deleteLastBall });
    expect(deleteLastBall).not.toHaveBeenCalled();
  });
});
