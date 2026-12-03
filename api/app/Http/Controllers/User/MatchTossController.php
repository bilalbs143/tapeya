<?php

namespace App\Http\Controllers\User;

use App\Enums\Event\MatchStatusEnum;
use App\Enums\Event\TossChoiceEnum;
use App\Events\Scoring\MatchStateUpdated;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Http\Requests\User\UpdateMatchTossRequest;
use App\Http\Resources\User\TournamentMatchResource;
use App\Models\TournamentMatch;
use App\Services\Broadcast\GraphicContextOrchestrator;
use App\Services\Broadcast\SyncUserOwnedOverlayCommand;
use App\Services\MatchParticipationService;
use App\Services\MatchStateService;
use App\Services\QuickMatch\QuickMatchService;
use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;

class MatchTossController extends Controller
{
    use BaseControllerTrait;

    /**
     * Record toss for a match (Step 6 in tournament_flow).
     *
     * Only organizers. Winning team must be home or away in this match.
     * Quick matches: promote squad → XI in the same request (same invariant as create-with-toss).
     */
    public function update(
        UpdateMatchTossRequest $request,
        TournamentMatch $match,
        MatchStateService $matchStateService,
        QuickMatchService $quickMatches,
        SyncUserOwnedOverlayCommand $syncUserOwnedOverlayCommand,
        GraphicContextOrchestrator $graphicContextOrchestrator,
        MatchParticipationService $participation,
    ): JsonResponse {
        $authUser = $request->user();

        if (! $authUser->canOperateMatchInApp($match)) {
            return $this->forbidden('You cannot record the toss for this match.');
        }

        // Toss may be recorded once, and corrected only until the first ball is bowled.
        $status = $match->status instanceof MatchStatusEnum ? $match->status : MatchStatusEnum::tryFrom((string) $match->status);
        $correctable = $status === MatchStatusEnum::TOSS_DONE && ! $participation->matchHasBalls($match);
        if ($status !== MatchStatusEnum::SCHEDULED && ! $correctable) {
            return $this->conflict('The toss can only be changed before the first ball is bowled.');
        }

        $winningTeamId = (int) $request->validated('winning_team_id');
        if (! in_array($winningTeamId, [$match->home_team_id, $match->away_team_id], true)) {
            return $this->forbidden('Winning team must be one of the match teams (home or away).');
        }

        try {
            if ($match->isQuick()) {
                $quickMatches->promoteSquadToPlayingEleven($match);
            }
        } catch (ValidationException $e) {
            $first = collect($e->errors())->flatten()->first();

            return $this->conflict(is_string($first) ? $first : 'Could not set playing eleven for toss.');
        }

        $chose = $request->validated('chose_to_bat_or_bowl');
        $match->update([
            'toss_winner_team_id' => $winningTeamId,
            'chose_to_bat_or_bowl' => $chose,
            'status' => 'toss_done',
            // A corrected toss can flip who bats — openers picked for the old order no longer apply.
            ...($correctable ? ['pending_crease' => null] : []),
        ]);

        $otherTeamId = $match->home_team_id === $winningTeamId ? $match->away_team_id : $match->home_team_id;
        $battingFirst = $chose === TossChoiceEnum::BAT->value;
        $innings1Batting = $battingFirst ? $winningTeamId : $otherTeamId;
        $innings1Bowling = $battingFirst ? $otherTeamId : $winningTeamId;

        if ($match->innings()->exists()) {
            // Toss corrected before ball 1 — keep the innings rows aligned with the new batting order.
            $match->innings()->where('innings_number', 1)->update([
                'batting_team_id' => $innings1Batting,
                'bowling_team_id' => $innings1Bowling,
            ]);
            $match->innings()->where('innings_number', 2)->update([
                'batting_team_id' => $innings1Bowling,
                'bowling_team_id' => $innings1Batting,
            ]);
        } else {
            $match->innings()->createMany([
                [
                    'innings_number' => 1,
                    'batting_team_id' => $innings1Batting,
                    'bowling_team_id' => $innings1Bowling,
                    'status' => 'not_started',
                ],
                [
                    'innings_number' => 2,
                    'batting_team_id' => $innings1Bowling,
                    'bowling_team_id' => $innings1Batting,
                    'status' => 'not_started',
                ],
            ]);
        }

        $match->load(['homeTeam', 'awayTeam', 'winningTeam', 'tossWinnerTeam', 'innings', 'playerOfMatch', 'stream']);

        $fresh = $match->fresh() ?? $match;
        if ($syncUserOwnedOverlayCommand->advanceIfPresent($fresh, $authUser->id)) {
            $graphicContextOrchestrator->syncAndBroadcast($fresh);
        }

        // Broadcast the full match state now that toss result and both innings
        // rows are persisted, so subscribers can show batting/bowling teams and
        // match status before the first ball is bowled.
        $matchState = $matchStateService->build($fresh);
        MatchStateUpdated::dispatch($match->id, $matchState);

        return $this->success(
            new TournamentMatchResource($match),
            'Toss recorded.'
        );
    }
}
