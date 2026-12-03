<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Http\Requests\User\StoreTeamSquadRequest;
use App\Http\Resources\User\UserResource;
use App\Models\Team;
use App\Models\Tournament;
use App\Models\User;
use App\Services\Tournament\TournamentSquadService;
use App\Services\Tournament\TournamentTeamSquadValidator;
use Illuminate\Http\JsonResponse;

class TournamentTeamSquadController extends Controller
{
    use BaseControllerTrait;

    public function __construct(
        private readonly TournamentTeamSquadValidator $squadValidator,
        private readonly TournamentSquadService $squads,
    ) {}

    public function show(Tournament $tournament, Team $team): JsonResponse
    {
        if (! $tournament->teams()->where('teams.id', $team->id)->exists()) {
            return $this->failure('Team is not attached to this tournament.', 'NOT_FOUND');
        }

        $ids = $this->squads->playerIds($tournament, $team);

        return $this->success(UserResource::collection(
            User::query()->whereKey($ids)->orderBy('name')->orderBy('nickname')->get()
        ));
    }

    public function occupancy(Tournament $tournament): JsonResponse
    {
        $excludeTeamId = request()->integer('exclude_team_id') ?: null;

        return $this->success(
            $this->squadValidator->tournamentOccupancy($tournament, $excludeTeamId),
        );
    }

    public function store(StoreTeamSquadRequest $request, Tournament $tournament, Team $team): JsonResponse
    {
        if (! $tournament->teams()->where('teams.id', $team->id)->exists()) {
            return $this->failure('Team is not attached to this tournament.', 'NOT_FOUND');
        }

        $playerIds = $request->validated('player_ids');

        $conflictMessage = $this->squadValidator->conflictMessage(
            $tournament,
            $team->id,
            $playerIds,
            $this->squads->playerIds($tournament, $team),
        );
        if ($conflictMessage !== null) {
            return $this->failure($conflictMessage, 'VALIDATION_ERROR', [
                'player_ids' => [$conflictMessage],
            ]);
        }

        // Tournament-scoped: other tournaments and the club roster are untouched.
        $this->squads->save($tournament, $team, array_map('intval', $playerIds));

        return $this->success(
            [
                'team_id' => $team->id,
                'player_ids' => array_values(array_map('intval', $playerIds)),
            ],
            'Team squad updated.',
            'SUCCESS'
        );
    }
}
