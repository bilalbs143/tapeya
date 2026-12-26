import { describe, expect, it } from 'vitest';

import type { ScoringSession } from '../model/scoringSession';
import {
  buildWicketSummaryModel,
  isCountableWicketBall,
  wicketSummaryBoundariesValue,
  wicketSummaryChipLabel,
  wicketSummaryOversLine,
  wicketSummaryPartnershipValue,
  wicketSummaryScoreHero,
} from './wicketSummary';

const session = {
  matchStatus: 'in_progress',
  matchComplete: false,
  resultSummary: null,
  needsNewBatter: true,
  needsNewBowler: false,
  vacantEnd: 'striker',
  inningsId: 1,
  inningsNumber: 1,
  isSuperOver: false,
  maxBalls: null,
  maxWickets: null,
  tiePending: false,
  tieDecision: null,
  superOver: null,
  battingTeamId: 10,
  bowlingTeamId: 11,
  striker: null,
  nonStriker: null,
  bowler: null,
  dismissedPlayerIds: [],
  bowlerOvers: {},
  runs: 42,
  wickets: 3,
  oversDisplay: '8.2',
  overNumber: 8,
  ballsInOver: 2,
  freeHit: false,
  inningsComplete: false,
  target: null,
  runsToWin: null,
  ballsRemaining: null,
  currentRunRate: '5.1',
  requiredRunRate: null,
  deliveries: [],
  extras: 0,
  partnership: null,
  homeXi: [],
  awayXi: [],
  wagonWheelEnabled: false,
  activeBreak: null,
} satisfies ScoringSession;

describe('wicketSummary helpers', () => {
  it('builds chip labels', () => {
    expect(wicketSummaryChipLabel('bowled')).toBe('BOWLED');
    expect(wicketSummaryChipLabel('caught', '', { fielderId: 1, bowlerId: 1 })).toBe('CAUGHT BOWLED');
  });

  it('skips retired hurt for the summary gate', () => {
    expect(isCountableWicketBall({ is_wicket: true, dismissal_type: 'bowled' })).toBe(true);
    expect(isCountableWicketBall({ is_wicket: true, dismissal_type: 'retired_hurt' })).toBe(false);
  });

  it('builds a summary model from the stored ball', () => {
    const model = buildWicketSummaryModel({
      apiBall: {
        is_wicket: true,
        dismissal_type: 'caught',
        out_player_id: 5,
        out_player_name: 'Ali Khan',
        bowler_id: 9,
        fielder_id: 12,
        out_player_stats: { runs: 18, balls: 14, fours: 2, sixes: 0, strike_rate: '128.6' },
      },
      matchState: session,
      nameById: { '9': 'Omar', '12': 'Sara' },
      battingShort: 'BLU',
    });
    expect(model.chipLabel).toBe('CAUGHT');
    expect(model.scoreDisplay).toBe('42/3');
    expect(model.batter.name).toBe('Ali Khan');
    expect(model.batter.runs).toBe(18);
    expect(model.bowlerName).toBe('Omar');
    expect(model.fielderName).toBe('Sara');
    expect(model.howLine).toBe('c Sara b Omar');
  });

  it('scores the innings the wicket ended, not the next one match_state moved to', () => {
    const model = buildWicketSummaryModel({
      apiBall: {
        is_wicket: true,
        dismissal_type: 'bowled',
        out_player_id: 5,
        bowler_id: 9,
        innings_snapshot: {
          innings_id: 1,
          total_runs: 2,
          total_wickets: 1,
          overs_display: '0.2',
          current_run_rate: '6.00',
        },
      },
      matchState: {
        ...session,
        inningsId: 2,
        inningsNumber: 2,
        runs: 0,
        wickets: 0,
        runsToWin: 3,
        ballsRemaining: 12,
      },
      nameById: { '9': 'Omar' },
      battingShort: 'BLU',
    });
    expect(model.inningsId).toBe(1);
    expect(model.scoreDisplay).toBe('2/1');
    expect(model.oversDisplay).toBe('0.2');
    expect(model.currentRunRate).toBe('6.00');
    expect(model.chaseLine).toBeNull();
    expect(model.partnership).toBeNull();
  });

  it('words a run out without crediting the bowler, and shows the stand it broke', () => {
    const model = buildWicketSummaryModel({
      apiBall: {
        is_wicket: true,
        dismissal_type: 'run_out',
        out_player_id: 5,
        bowler_id: 9,
        fielder_id: 12,
        innings_snapshot: {
          innings_id: 1,
          total_runs: 42,
          total_wickets: 3,
          overs_display: '8.2',
          partnership: { runs: 14, balls: 4 },
        },
      },
      matchState: { ...session, partnership: { runs: 0, balls: 0 } },
      nameById: { '9': 'Omar', '12': 'Sara' },
      battingShort: 'BLU',
    });
    expect(model.howLine).toBe('run out (Sara)');
    expect(model.partnership).toEqual({ runs: 14, balls: 4 });
  });

  it('uses the Super Over wicket cap in the chase line', () => {
    const model = buildWicketSummaryModel({
      apiBall: { is_wicket: true, dismissal_type: 'bowled', out_player_id: 5, bowler_id: 9 },
      matchState: {
        ...session,
        inningsNumber: 4,
        isSuperOver: true,
        maxWickets: 2,
        wickets: 1,
        runsToWin: 1,
        ballsRemaining: 3,
      },
      nameById: {},
      battingShort: 'BLU',
      playersPerSide: 11,
    });
    expect(model.chaseLine).toBe('BLU need 1 run with 1 wicket and 3 balls');
  });

  it('formats hero / overs / partnership display strings', () => {
    expect(wicketSummaryScoreHero('42/3')).toBe('42-3');
    expect(wicketSummaryOversLine({ oversDisplay: '8.2', oversPerSide: 20, currentRunRate: '5.1' })).toBe(
      '8.2 / 20 overs · CRR 5.1'
    );
    expect(wicketSummaryOversLine({ oversDisplay: '8.2', oversPerSide: null, currentRunRate: null })).toBe('8.2 overs');
    expect(wicketSummaryPartnershipValue({ runs: 12, balls: 8 })).toBe('12(8)');
    expect(wicketSummaryPartnershipValue(null)).toBe('0(0)');
    expect(wicketSummaryBoundariesValue(2, 1)).toBe('2 / 1');
  });
});
