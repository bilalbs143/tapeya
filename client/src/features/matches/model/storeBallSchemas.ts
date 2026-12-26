import { z } from 'zod';

import { unwrapData } from '@/shared/api/unwrap';

import { type ScoringSession, scoringStateWireSchema, toScoringSession } from './scoringSession';

const outPlayerStatsSchema = z
  .object({
    runs: z.number().optional(),
    balls: z.number().optional(),
    fours: z.number().optional(),
    sixes: z.number().optional(),
    strike_rate: z.union([z.string(), z.number()]).optional(),
  })
  .passthrough();

export const storedBallWireSchema = z
  .object({
    id: z.number().optional(),
    is_wicket: z.boolean().optional(),
    dismissal_type: z.string().nullable().optional(),
    dismissal_type_label: z.string().nullable().optional(),
    out_player_id: z.number().nullable().optional(),
    out_player_name: z.string().nullable().optional(),
    out_player_crease_time_seconds: z.number().nullable().optional(),
    out_player_stats: outPlayerStatsSchema.nullable().optional(),
    bowler_id: z.number().nullable().optional(),
    fielder_id: z.number().nullable().optional(),
    striker_id: z.number().nullable().optional(),
    shot_position: z.string().nullable().optional(),
    /** The dismissal's own innings after this ball (wickets only) — match_state may already be the next innings. */
    innings_snapshot: z
      .object({
        innings_id: z.number(),
        total_runs: z.number(),
        total_wickets: z.number(),
        overs_display: z.string(),
        current_run_rate: z.union([z.string(), z.number()]).nullable().optional(),
        /** The stand this wicket broke. */
        partnership: z.object({ runs: z.number(), balls: z.number() }).optional(),
      })
      .nullable()
      .optional(),
  })
  .passthrough();

export type StoredBallWire = z.infer<typeof storedBallWireSchema>;

export const storeBallResponseWireSchema = z.object({
  /** Null when the ball was saved and then deleted before this resend arrived. */
  ball: storedBallWireSchema.nullable(),
  match_state: scoringStateWireSchema,
});

export type StoreBallResult = {
  ball: StoredBallWire | null;
  matchState: ScoringSession;
};

export function parseStoreBallResponse(raw: unknown): StoreBallResult {
  const data = unwrapData(storeBallResponseWireSchema)(raw);
  return {
    ball: data.ball,
    matchState: toScoringSession(data.match_state),
  };
}
