<?php

namespace App\Http\Controllers\User;

use App\Enums\Event\MatchStatusEnum;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Http\Requests\User\AttachTeamsToTournamentRequest;
use App\Http\Requests\User\StoreTeamSquadRequest;
use App\Http\Requests\User\UpdateTournamentTeamRequest;
use App\Http\Resources\User\TeamResource;
use App\Http\Resources\User\UserResource;
use App\Models\Team;
use App\Models\Tournament;
use App\Models\User;
use App\Services\Tournament\TournamentSquadService;
use App\Services\Tournament\TournamentTeamSquadValidator;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class TournamentTeamController extends Controller
{
    use BaseControllerTrait;

    public function __construct(
        private readonly TournamentTeamSquadValidator $squadValidator,
        private readonly TournamentSquadService $squads,
    ) {}

    /**
     * List teams attached to a tournament.
     * GET /tournaments/{tournament}/teams
     * Each team includes group_index from the tournament_team pivot when tournament has groups.
     */
    public function index(Tournament $tournament): JsonResponse
    {
        if (! request()->user()?->canViewTournament($tournament)) {
            return $this->forbidden('This tournament is private.');
        }

        $teams = $tournament->teams()
            ->with(['owner', 'creator'])
            ->orderBy('name')
            ->get();

        // Effective tournament squad size (own squad, else club roster).
        $counts = $this->squads->countsByTeam($tournament);
        $teams->each(fn (Team $team) => $team->setAttribute('squad_count', $counts[(int) $team->id] ?? 0));

        return $this->success(TeamResource::collection($teams));
    }

    /**
     * This tournament's squad for the team (own squad, else the club roster).
     * GET /tournaments/{tournament}/teams/{team}/squad
     */
    public function showSquad(Tournament $tournament, Team $team): JsonResponse
    {
        if (! request()->user()?->canViewTournament($tournament)) {
            return $this->forbidden('This tournament is private.');
        }
        if (! $this->squads->isAttached($tournament, $team)) {
            return $this->failure('Team is not attached to this tournament.', 'NOT_FOUND');
        }

        $ids = $this->squads->playerIds($tournament, $team);
        $players = User::query()->whereKey($ids)->orderBy('name')->orderBy('nickname')->get();

        return $this->success([
            'team_id' => $team->id,
            'own_squad' => $this->squads->hasOwnSquad($tournament, $team),
            'players' => UserResource::collection($players),
        ]);
    }

    /**
     * Replace this tournament's squad for the team — other tournaments and the club roster are untouched.
     * PUT /tournaments/{tournament}/teams/{team}/squad  { player_ids: int[] }
     */
    public function updateSquad(StoreTeamSquadRequest $request, Tournament $tournament, Team $team): JsonResponse
    {
        $user = $request->user();
        if (! $user->canOperateTournamentInApp($tournament) && ! $user->canManageTeam($team)) {
            return $this->forbidden('Only tournament staff or the team owner can manage this squad.');
        }
        if (! $this->squads->isAttached($tournament, $team)) {
            return $this->failure('Team is not attached to this tournament.', 'NOT_FOUND');
        }

        $playerIds = array_values(array_map('intval', $request->validated('player_ids') ?? []));

        $conflict = $this->squadValidator->conflictMessage(
            $tournament,
            $team->id,
            $playerIds,
            $this->squads->playerIds($tournament, $team),
        );
        if ($conflict !== null) {
            return $this->failure($conflict, 'VALIDATION_ERROR', ['player_ids' => [$conflict]]);
        }

        $this->squads->save($tournament, $team, $playerIds);

        return $this->success(
            ['team_id' => $team->id, 'player_ids' => $playerIds],
            'Tournament squad updated.',
            'SUCCESS'
        );
    }

    /**
     * Go back to the club roster for this tournament (drops the tournament-only squad).
     * DELETE /tournaments/{tournament}/teams/{team}/squad
     */
    public function resetSquad(Tournament $tournament, Team $team): JsonResponse
    {
        $user = request()->user();
        if (! $user->canOperateTournamentInApp($tournament) && ! $user->canManageTeam($team)) {
            return $this->forbidden('Only tournament staff or the team owner can manage this squad.');
        }
        if (! $this->squads->isAttached($tournament, $team)) {
            return $this->failure('Team is not attached to this tournament.', 'NOT_FOUND');
        }

        // The club roster must not put a player on two teams of this tournament.
        $clubIds = $team->players()->pluck('users.id')->map(fn ($id) => (int) $id)->all();
        $conflict = $this->squadValidator->conflictMessage(
            $tournament,
            $team->id,
            $clubIds,
            $this->squads->playerIds($tournament, $team),
        );
        if ($conflict !== null) {
            return $this->failure($conflict, 'VALIDATION_ERROR', ['player_ids' => [$conflict]]);
        }

        $this->squads->resetToClubRoster($tournament, $team);

        return $this->success(['team_id' => $team->id, 'own_squad' => false], 'Squad reset to the club roster.', 'SUCCESS');
    }

    /**
     * Players already rostered on other teams in this tournament (for squad pickers).
     * GET /tournaments/{tournament}/squad-occupancy?exclude_team_id=
     */
    public function squadOccupancy(Tournament $tournament): JsonResponse
    {
        if (! request()->user()?->canViewTournament($tournament)) {
            return $this->forbidden('This tournament is private.');
        }

        $excludeTeamId = request()->integer('exclude_team_id') ?: null;

        return $this->success(
            $this->squadValidator->tournamentOccupancy($tournament, $excludeTeamId),
        );
    }

    /**
     * Attach one or more teams to a tournament.
     *
     * Follows the docs: teams are created independently, then added to a tournament.
     * Only organizers can attach teams to tournaments.
     */
    public function store(AttachTeamsToTournamentRequest $request, Tournament $tournament): JsonResponse
    {
        $user = $request->user();

        if (! $user->canOperateTournamentInApp($tournament)) {
            return $this->forbidden('You cannot manage teams for this tournament.');
        }

        $teamIds = $request->validated('team_ids');
        $groupIndex = $request->validated('group_index');

        $alreadyAttached = $tournament->teams()->pluck('teams.id')->all();
        $duplicates = array_values(array_intersect($teamIds, $alreadyAttached));
        if (! empty($duplicates)) {
            return $this->failure('Team is already added to this tournament.', 'VALIDATION_ERROR');
        }

        $newTeamIds = array_values(array_diff($teamIds, $alreadyAttached));
        $currentCount = count($alreadyAttached);

        $teamLimit = $tournament->number_of_teams;
        if ($teamLimit !== null && $currentCount + count($newTeamIds) > $teamLimit) {
            return $this->failure(
                'This tournament already has the maximum number of teams ('.$teamLimit.').',
                'VALIDATION_ERROR'
            );
        }

        if ($tournament->number_of_groups > 1 && ($groupIndex === null || $groupIndex < 1 || $groupIndex > $tournament->number_of_groups)) {
            return $this->failure('Group index is required and must be between 1 and '.$tournament->number_of_groups.' for this tournament.', 'VALIDATION_ERROR');
        }

        $groupCap = $tournament->groupCapacity();
        if ($groupCap !== null && $groupIndex !== null
            && $tournament->teamsInGroupCount((int) $groupIndex) + count($newTeamIds) > $groupCap) {
            return $this->failure("This group is full ({$groupCap} teams). Pick another group.", 'VALIDATION_ERROR');
        }

        $pivot = $groupIndex !== null ? ['group_index' => $groupIndex] : [];
        foreach ($teamIds as $teamId) {
            $tournament->teams()->syncWithoutDetaching([$teamId => $pivot]);
        }
        // A Quick Match side that joins a tournament is a real club from now on.
        Team::query()->whereIn('id', $teamIds)->where('is_ad_hoc', true)->update(['is_ad_hoc' => false]);

        $tournament->load('teams');

        return $this->success(
            [
                'tournament_id' => $tournament->id,
                'team_ids' => $tournament->teams->pluck('id')->values()->all(),
            ],
            'Teams attached to tournament.',
            'SUCCESS'
        );
    }

    /**
     * Update a team's group in the tournament (organizer only).
     * PATCH /tournaments/{tournament}/teams/{team}
     */
    public function update(UpdateTournamentTeamRequest $request, Tournament $tournament, Team $team): JsonResponse
    {
        if (! $request->user()->canOperateTournamentInApp($tournament)) {
            return $this->forbidden('You cannot manage teams for this tournament.');
        }

        if (! $tournament->teams()->where('teams.id', $team->id)->exists()) {
            return $this->failure('Team is not attached to this tournament.', 'NOT_FOUND');
        }

        if ($tournament->number_of_groups <= 1) {
            return $this->failure('This tournament does not use groups.', 'VALIDATION_ERROR');
        }

        // Standings pair a team's group with each fixture's group, so a team that
        // already has fixtures would end up split across two groups.
        $hasFixtures = $tournament->matches()
            ->where(fn ($q) => $q->where('home_team_id', $team->id)->orWhere('away_team_id', $team->id))
            ->where('status', '!=', MatchStatusEnum::CANCELLED->value)
            ->exists();
        if ($hasFixtures) {
            return $this->conflict("{$team->name} already has fixtures. Remove them before moving the team to another group.");
        }

        $groupIndex = $request->validated('group_index');
        $currentGroup = $tournament->teams()->where('teams.id', $team->id)->first()?->pivot?->group_index;
        $groupCap = $tournament->groupCapacity();
        if ($groupCap !== null && $groupIndex !== null && (int) $currentGroup !== (int) $groupIndex
            && $tournament->teamsInGroupCount((int) $groupIndex) >= $groupCap) {
            return $this->failure("This group is full ({$groupCap} teams). Pick another group.", 'VALIDATION_ERROR');
        }

        $tournament->teams()->updateExistingPivot($team->id, ['group_index' => $groupIndex]);

        return $this->success(
            [
                'tournament_id' => $tournament->id,
                'team_id' => $team->id,
                'group_index' => $groupIndex,
            ],
            'Team group updated.',
            'SUCCESS'
        );
    }

    /**
     * Remove a team from a tournament.
     *
     * Only the tournament organizer can remove a team.
     * Team cannot be removed if it is involved in any match where toss has been done.
     * Cascade: scheduled matches involving this team are deleted (match squads, players, innings, balls).
     * DELETE /tournaments/{tournament}/teams/{team}
     */
    public function destroy(Tournament $tournament, Team $team): JsonResponse
    {
        $user = request()->user();

        if (! $user->canOperateTournamentInApp($tournament)) {
            return $this->forbidden('You cannot manage teams for this tournament.');
        }

        if (! $tournament->teams()->where('teams.id', $team->id)->exists()) {
            return $this->failure('Team is not attached to this tournament.', 'NOT_FOUND');
        }

        $matchesInvolvingTeam = $tournament->matches()
            ->where(function ($q) use ($team) {
                $q->where('home_team_id', $team->id)
                    ->orWhere('away_team_id', $team->id);
            });

        // Do not allow removal if the team has a scheduled match; also not after toss
        $hasScheduledMatch = (clone $matchesInvolvingTeam)
            ->where('status', 'scheduled')
            ->exists();
        $hasMatchAfterToss = (clone $matchesInvolvingTeam)
            ->where('status', '!=', 'scheduled')
            ->exists();

        if ($hasScheduledMatch) {
            return $this->forbidden('Cannot remove team from tournament while it has a scheduled match. Remove or reschedule the match first.');
        }

        if ($hasMatchAfterToss) {
            return $this->forbidden('Cannot remove team from tournament after toss has been done for a match involving this team.');
        }

        DB::transaction(function () use ($tournament, $team, $matchesInvolvingTeam) {
            $matchesInvolvingTeam->delete();
            $tournament->teams()->detach($team->id);
            DB::table('tournament_team_players')
                ->where('tournament_id', $tournament->id)
                ->where('team_id', $team->id)
                ->delete();
        });

        return $this->success(
            [
                'tournament_id' => $tournament->id,
                'team_id' => $team->id,
            ],
            'Team removed from tournament.',
            'SUCCESS'
        );
    }
}
