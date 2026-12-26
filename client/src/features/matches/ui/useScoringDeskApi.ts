import {
  useDeclareResultMutation,
  useDeleteBallMutation,
  useDeleteLastBallMutation,
  useEndInningsMutation,
  useEndMatchMutation,
  useFinishTieMutation,
  useGetMatchResultQuery,
  useGetScorecardQuery,
  useGetScoringFixtureQuery,
  useGetScoringStateQuery,
  useRemoveSuperOverMutation,
  useReviseTargetMutation,
  useStoreBallMutation,
  useUpdateBallMutation,
  useUpdateCreaseMutation,
} from '../api/matchesApi';

/** RTK queries + mutations for the scoring desk. */
export function useScoringDeskApi(matchId: number) {
  const fixtureQuery = useGetScoringFixtureQuery(matchId);
  const stateQuery = useGetScoringStateQuery(matchId);
  const scorecardQuery = useGetScorecardQuery(matchId);
  const resultQuery = useGetMatchResultQuery(matchId);

  const [storeBall, storeState] = useStoreBallMutation();
  const [updateBall, updateBallState] = useUpdateBallMutation();
  const [deleteBall, deleteBallState] = useDeleteBallMutation();
  const [deleteLastBall, undoState] = useDeleteLastBallMutation();
  const [updateCrease, creaseState] = useUpdateCreaseMutation();
  const [reviseTarget, reviseTargetState] = useReviseTargetMutation();
  const [endInnings, endInningsState] = useEndInningsMutation();
  const [endMatch, endMatchState] = useEndMatchMutation();
  const [declareResult, declareResultState] = useDeclareResultMutation();
  const [finishTie, finishTieState] = useFinishTieMutation();
  const [removeSuperOver, removeSuperOverState] = useRemoveSuperOverMutation();

  return {
    fixtureQuery,
    stateQuery,
    scorecardQuery,
    resultQuery,
    storeBall,
    storeState,
    updateBall,
    updateBallState,
    deleteBall,
    deleteBallState,
    deleteLastBall,
    undoState,
    updateCrease,
    creaseState,
    reviseTarget,
    reviseTargetState,
    endInnings,
    endInningsState,
    endMatch,
    endMatchState,
    declareResult,
    declareResultState,
    finishTie,
    finishTieState,
    removeSuperOver,
    removeSuperOverState,
    saving: storeState.isLoading || undoState.isLoading,
  };
}
