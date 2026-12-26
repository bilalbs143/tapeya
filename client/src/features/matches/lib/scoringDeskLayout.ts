import type { ScoringFixture } from '../model/scoringFixture';
import type { CreasePlayer, ScoringSession, XiPlayer } from '../model/scoringSession';
import { creaseReady, creaseSlot, xiForTeam } from '../model/scoringSession';
import type { ScoreTab } from './scoreTabs';
import { isChaseInnings, superOverEligible } from './superOver';

export type ScoringConnectionState = 'online' | 'reconnecting' | 'offline' | 'stale';
export type ScoringCreaseNeeds = 'openers' | 'batter' | 'bowler';

export type ScoringDeskSide = {
  id: number;
  name: string;
  short: string;
};

export type ScoringDeskLayout = {
  ready: boolean;
  batters: XiPlayer[];
  bowlers: XiPlayer[];
  /** Crease picker lists: the XI, narrowed by Super Over rules while one is played. */
  creaseBatters: XiPlayer[];
  creaseBowlers: XiPlayer[];
  /** Replaces the per-bowler overs cap in the bowler picker (Super Overs have their own rule). */
  bowlerRule: string | null;
  batting: ScoringDeskSide | null;
  fielding: ScoringDeskSide | null;
  playersPerSide: number;
  needDeclareXi: boolean;
  settingFirstBall: boolean;
  creaseNeeds: ScoringCreaseNeeds;
  showCreaseDialog: boolean;
  battingSideKey: 'home' | 'away';
  stays: CreasePlayer | null;
  staysOnStrike: boolean;
  battersDone: boolean;
  lockNote: string;
  canUndo: boolean;
  /** Set while a Super Over is being played: the action menu's Super Over group. */
  superOverMenu: { canRemove: boolean; canFinishTie: boolean } | null;
};

/** Pure layout flags for the live scoring desk (no React). */
export function deriveScoringDeskLayout(args: {
  session: ScoringSession;
  fixture: ScoringFixture;
  tab: ScoreTab;
  summaryOpen: boolean;
  declareOpen: boolean;
  creaseOpen: boolean;
  connectionState: ScoringConnectionState;
}): ScoringDeskLayout {
  const { session, fixture, tab, summaryOpen, declareOpen, creaseOpen, connectionState } = args;

  const slot = creaseSlot(session);
  const ready = creaseReady(session) && fixture.canOperate;
  const homeId = fixture.home?.id ?? null;
  const batters = xiForTeam(session, session.battingTeamId, homeId);
  const bowlers = xiForTeam(session, session.bowlingTeamId, homeId);
  const batting =
    session.battingTeamId != null && fixture.away?.id === session.battingTeamId ? fixture.away : fixture.home;
  const fielding =
    session.bowlingTeamId != null && fixture.away?.id === session.bowlingTeamId ? fixture.away : fixture.home;

  const noBallsYet =
    session.deliveries.length === 0 &&
    session.runs === 0 &&
    session.wickets === 0 &&
    session.overNumber === 0 &&
    session.ballsInOver === 0;
  const playersPerSide = fixture.playersPerSide ?? 11;
  const needDeclareXi =
    fixture.canOperate &&
    noBallsYet &&
    (session.homeXi.length < playersPerSide || session.awayXi.length < playersPerSide);
  const settingFirstBall =
    fixture.canOperate && !session.inningsComplete && noBallsYet && (slot !== 'ready' || needDeclareXi);
  const creaseNeeds: ScoringCreaseNeeds = slot === 'bowler' ? 'bowler' : slot === 'openers' ? 'openers' : 'batter';
  const showCreaseDialog =
    fixture.canOperate &&
    slot !== 'ready' &&
    !session.inningsComplete &&
    !summaryOpen &&
    !declareOpen &&
    tab === 'pad' &&
    (settingFirstBall ? creaseOpen : true);
  const battingSideKey: 'home' | 'away' =
    fixture.tossWinnerId != null && fixture.home && fixture.away
      ? (fixture.tossWinnerId === fixture.home.id) === (fixture.choseTo === 'bat')
        ? 'home'
        : 'away'
      : 'home';

  const stays = creaseNeeds === 'batter' ? (slot === 'non_striker' ? session.striker : session.nonStriker) : null;
  const staysOnStrike = creaseNeeds === 'batter' && slot === 'non_striker';
  const battersDone = Boolean(session.striker && session.nonStriker);
  const lockNote =
    connectionState === 'stale'
      ? 'Pad stopped — resolve the sync conflict'
      : !fixture.canOperate
        ? 'View only — you are not scoring this match'
        : session.tiePending
          ? session.tieDecision?.canFinishTie === false
            ? 'Scores Level — Super Over Next'
            : 'Scores Level — Super Over or Tie'
          : session.inningsComplete
            ? 'Innings Complete'
            : 'Pad unlocks once the crease is set';
  const canUndo = session.runs > 0 || session.wickets > 0 || session.deliveries.length > 0 || session.overNumber > 0;

  const so = session.superOver;
  const out = new Set(session.dismissedPlayerIds);
  const canBat = batters.filter((p) => !out.has(p.id));
  const creaseBatters = so
    ? superOverEligible(canBat, { xiIds: so.battingXiIds, bannedIds: so.bannedBatterIds })
    : canBat;
  // At an over change the previous over's bowler can't bowl again.
  const lastOverBowler = !noBallsYet && slot === 'bowler' ? (session.bowler?.id ?? null) : null;
  const creaseBowlers = so
    ? superOverEligible(bowlers, { xiIds: so.bowlingXiIds, bannedIds: so.bannedBowlerIds }, lastOverBowler)
    : bowlers.filter((p) => p.id !== lastOverBowler);
  const bowlerRule = so ? 'No bowler bowls two overs in a row' : null;

  // A round can be removed until its first ball: first innings of the round, nothing bowled.
  const superOverMenu = session.superOver
    ? {
        canRemove: !isChaseInnings(session.inningsNumber) && noBallsYet,
        canFinishTie: session.superOver.canFinishTie,
      }
    : null;

  return {
    ready,
    batters,
    bowlers,
    creaseBatters,
    creaseBowlers,
    bowlerRule,
    batting,
    fielding,
    playersPerSide,
    needDeclareXi,
    settingFirstBall,
    creaseNeeds,
    showCreaseDialog,
    battingSideKey,
    stays,
    staysOnStrike,
    battersDone,
    lockNote,
    canUndo,
    superOverMenu,
  };
}
