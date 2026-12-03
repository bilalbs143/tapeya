<?php

namespace App\Http\Controllers\User;

use App\Events\Scoring\MatchStateUpdated;
use App\Exceptions\Scoring\ScoringConflictException;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Http\Requests\User\StartSuperOverRequest;
use App\Jobs\RefreshMatchStatsJob;
use App\Jobs\SyncMatchGraphicContextJob;
use App\Models\TournamentMatch;
use App\Services\MatchStateService;
use App\Services\SuperOver\SuperOverService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Scorer decisions on a level match (docs/SUPER_OVER.md §7.2). Operator-only; every
 * change is broadcast as match state. A conflict (409) means the match moved on
 * (another scorer, a stale screen) and the client should refresh.
 */
class SuperOverController extends Controller
{
    use BaseControllerTrait;

    public function __construct(
        private readonly SuperOverService $superOvers,
        private readonly MatchStateService $matchStateService,
    ) {}

    public function store(StartSuperOverRequest $request, TournamentMatch $match): JsonResponse
    {
        return $this->decide($request, $match, 'Super Over started.', fn () => $this->superOvers->start(
            $match,
            (int) $request->validated('balls'),
            $request->validated('wickets') !== null ? (int) $request->validated('wickets') : null,
            (int) $request->validated('batting_first_team_id'),
        ));
    }

    public function finishTie(Request $request, TournamentMatch $match): JsonResponse
    {
        return $this->decide($request, $match, 'Match finished as a tie.', fn () => $this->superOvers->finishTie($match));
    }

    public function destroy(Request $request, TournamentMatch $match): JsonResponse
    {
        return $this->decide($request, $match, 'Super Over removed.', fn () => $this->superOvers->removeLatestRound($match));
    }

    private function decide(Request $request, TournamentMatch $match, string $message, Closure $action): JsonResponse
    {
        if (! $request->user()->canScoreMatchInApp($match)) {
            return $this->forbidden('You cannot score this match.');
        }

        try {
            $action();
        } catch (ScoringConflictException $e) {
            return $this->conflict($e->getMessage());
        }

        RefreshMatchStatsJob::dispatch($match->id)->delay(now()->addSeconds(3));
        SyncMatchGraphicContextJob::dispatch($match->id);

        $match = $match->fresh();
        $matchState = $this->matchStateService->build($match);
        MatchStateUpdated::dispatch($match->id, $matchState);

        return $this->success(
            [
                'match' => [
                    'id' => $match->id,
                    'status' => $match->status->value,
                    'tie_pending' => (bool) $match->tie_pending,
                    'result_summary' => $match->resultSummary(),
                ],
                'match_state' => $matchState,
            ],
            $message,
        );
    }
}
