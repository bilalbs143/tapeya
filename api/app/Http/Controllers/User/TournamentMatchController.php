<?php

namespace App\Http\Controllers\User;

use App\Enums\Event\MatchKindEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Http\Requests\User\GenerateFixturesRequest;
use App\Http\Requests\User\StoreTournamentMatchRequest;
use App\Http\Requests\User\UpdateTournamentMatchRequest;
use App\Http\Resources\User\TournamentMatchResource;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Services\Tournament\FixtureGeneratorService;
use App\Services\Tournament\TournamentMatchSchedulingService;
use Illuminate\Http\JsonResponse;

class TournamentMatchController extends Controller
{
    use BaseControllerTrait;

    public function __construct(
        protected TournamentMatchSchedulingService $tournamentMatchSchedulingService,
    ) {}

    /**
     * List matches for a tournament.
     * Query: all=1 to return all matches (no pagination); otherwise paginate with per_page.
     */
    public function index(Tournament $tournament): JsonResponse
    {
        if (! request()->user()?->canViewTournament($tournament)) {
            return $this->forbidden('This tournament is private.');
        }

        $query = $tournament->matches()
            ->where('kind', MatchKindEnum::TOURNAMENT)
            ->with(['homeTeam', 'awayTeam', 'winningTeam', 'tossWinnerTeam', 'stream'])
            ->orderBy('match_date')
            ->orderBy('match_time');

        return $this->success(TournamentMatchResource::collection($this->paginateOrAll($query)));
    }

    /**
     * Show a single match.
     */
    public function show(TournamentMatch $match): JsonResponse
    {
        if (! request()->user()?->canViewMatchScorecardInApp($match)) {
            return $this->forbidden('This match is private.');
        }
        $match->load(['homeTeam', 'awayTeam', 'winningTeam', 'tossWinnerTeam', 'tournament', 'playerOfMatch', 'stream']);

        return $this->success(new TournamentMatchResource($match));
    }

    /**
     * Create a match/fixture for a tournament (schedule).
     *
     * Only organizers can create matches. Teams must already be attached to the tournament.
     */
    public function store(StoreTournamentMatchRequest $request, Tournament $tournament): JsonResponse
    {
        $authUser = $request->user();

        if (! $authUser->canOperateTournamentInApp($tournament)) {
            return $this->forbidden('You cannot manage matches for this tournament.');
        }

        $result = $this->tournamentMatchSchedulingService->schedule(
            $tournament,
            $request->validated(),
        );

        if (! $result['ok']) {
            return $result['reason'] === 'forbidden'
                ? $this->forbidden($result['message'])
                : $this->failure($result['message'], 'VALIDATION_ERROR');
        }

        $match = $result['match'];

        $match->refresh()->load(['homeTeam', 'awayTeam', 'stream']);

        return $this->success(
            new TournamentMatchResource($match),
            'Match created.',
            'CREATED'
        );
    }

    /**
     * Round-robin generator. `dry_run` returns the plan only; otherwise the plan is created.
     * Pairs that already have a fixture are skipped, so re-running only fills gaps.
     */
    public function generate(GenerateFixturesRequest $request, Tournament $tournament, FixtureGeneratorService $generator): JsonResponse
    {
        if (! $request->user()->canOperateTournamentInApp($tournament)) {
            return $this->forbidden('You cannot manage fixtures for this tournament.');
        }

        $plan = $generator->plan($tournament, $request->validated('start_date'), $request->validated('times'));
        // Teams without a group are left out of a group stage — the sheet warns about them.
        $skipped = $generator->ungroupedTeams($tournament);

        if ($request->boolean('dry_run')) {
            return $this->success(['fixtures' => $plan, 'created' => 0, 'skipped_teams' => $skipped]);
        }

        $created = $generator->create($tournament, $plan);

        return $this->success(
            ['fixtures' => $plan, 'created' => $created, 'skipped_teams' => $skipped],
            $created ? "{$created} fixtures added." : 'Every pairing already has a fixture.',
            $created ? 'CREATED' : 'SUCCESS'
        );
    }

    /**
     * Organizer reschedule / re-pair a fixture. Only before the toss — the format and sides
     * are fixed once the match is under way.
     */
    public function update(UpdateTournamentMatchRequest $request, TournamentMatch $match): JsonResponse
    {
        if ($denied = $this->denyUnlessEditableFixture($request->user(), $match)) {
            return $denied;
        }

        $result = $this->tournamentMatchSchedulingService->update($match, $request->validated());

        if (! $result['ok']) {
            return $result['reason'] === 'forbidden'
                ? $this->forbidden($result['message'])
                : $this->failure($result['message'], 'VALIDATION_ERROR');
        }

        $match = $result['match']->refresh()->load(['homeTeam', 'awayTeam', 'winningTeam', 'tossWinnerTeam', 'stream']);

        return $this->success(new TournamentMatchResource($match), 'Fixture updated.');
    }

    /**
     * Remove a fixture that has not started (no toss). Started matches are ended via /end instead.
     */
    public function destroy(TournamentMatch $match): JsonResponse
    {
        if ($denied = $this->denyUnlessEditableFixture(request()->user(), $match)) {
            return $denied;
        }

        if ($match->stream()->exists()) {
            return $this->conflict('This fixture has a live stream attached — end the stream first.');
        }

        $match->delete();

        return $this->success(null, 'Fixture removed.');
    }

    private function denyUnlessEditableFixture(?User $user, TournamentMatch $match): ?JsonResponse
    {
        if (! $match->isTournamentKind() || $match->tournament === null) {
            return $this->failure('Only tournament fixtures can be edited here.', 'VALIDATION_ERROR');
        }

        if ($user === null || ! $user->canOperateTournamentInApp($match->tournament)) {
            return $this->forbidden('You cannot manage fixtures for this tournament.');
        }

        if ($match->status !== MatchStatusEnum::SCHEDULED) {
            return $this->conflict('This fixture has already started — it can no longer be changed.');
        }

        return null;
    }
}
