<?php

namespace App\Services\Tournament;

use App\Models\Team;
use App\Models\Tournament;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class TournamentTeamSquadValidator
{
    public function __construct(private readonly TournamentSquadService $squads) {}

    /**
     * Players from $playerIds who already belong to a different team in this tournament.
     *
     * @return Collection<int, object{player_id: int, player_name: string, team_id: int, team_name: string}>
     */
    public function crossTeamConflicts(Tournament $tournament, int $excludeTeamId, array $playerIds): Collection
    {
        $playerIds = array_values(array_unique(array_map('intval', $playerIds)));
        if ($playerIds === []) {
            return collect();
        }

        return $this->squads->effectiveRosterQuery()
            ->join('teams', 'teams.id', '=', 'roster.team_id')
            ->join('users', 'users.id', '=', 'roster.user_id')
            ->where('roster.tournament_id', $tournament->id)
            ->where('roster.team_id', '!=', $excludeTeamId)
            ->whereIn('roster.user_id', $playerIds)
            ->select([
                'users.id as player_id',
                DB::raw("COALESCE(NULLIF(users.name, ''), NULLIF(users.nickname, ''), CONCAT('Player #', users.id)) as player_name"),
                'teams.id as team_id',
                'teams.name as team_name',
            ])
            ->distinct()
            ->orderBy('player_name')
            ->get();
    }

    /**
     * All players currently rostered on other teams in the tournament (for client-side filtering).
     *
     * @return array<int, array{player_id: int, player_name: string, team_id: int, team_name: string}>
     */
    public function tournamentOccupancy(Tournament $tournament, ?int $excludeTeamId = null): array
    {
        $query = $this->squads->effectiveRosterQuery()
            ->join('teams', 'teams.id', '=', 'roster.team_id')
            ->join('users', 'users.id', '=', 'roster.user_id')
            ->where('roster.tournament_id', $tournament->id)
            ->select([
                'users.id as player_id',
                DB::raw("COALESCE(NULLIF(users.name, ''), NULLIF(users.nickname, ''), CONCAT('Player #', users.id)) as player_name"),
                'teams.id as team_id',
                'teams.name as team_name',
            ])
            ->distinct()
            ->orderBy('player_name');

        if ($excludeTeamId !== null) {
            $query->where('roster.team_id', '!=', $excludeTeamId);
        }

        return $query->get()
            ->map(fn ($row) => [
                'player_id' => (int) $row->player_id,
                'player_name' => (string) $row->player_name,
                'team_id' => (int) $row->team_id,
                'team_name' => (string) $row->team_name,
            ])
            ->values()
            ->all();
    }

    /**
     * Human-readable validation message for cross-team roster conflicts, or null when valid.
     *
     * When $currentPlayerIds is provided (squad sync), only newly added players are checked.
     */
    public function conflictMessage(
        Tournament $tournament,
        int $excludeTeamId,
        array $playerIds,
        ?array $currentPlayerIds = null,
    ): ?string {
        if ($currentPlayerIds !== null) {
            $playerIds = array_values(array_diff(
                array_map('intval', $playerIds),
                array_map('intval', $currentPlayerIds),
            ));
        }

        $conflicts = $this->crossTeamConflicts($tournament, $excludeTeamId, $playerIds);
        if ($conflicts->isEmpty()) {
            return null;
        }

        return $this->formatConflictMessage($conflicts, $tournament);
    }

    /**
     * Club roster sync validation across every tournament that still uses the club roster
     * (tournaments where the team saved its own squad are unaffected by club edits).
     */
    public function conflictMessageForTeam(Team $team, array $requestedPlayerIds): ?string
    {
        $currentPlayerIds = $team->players()->pluck('users.id')->all();

        $tournaments = $team->tournaments()
            ->wherePivot('has_own_squad', false)
            ->get(['tournaments.id', 'tournaments.tournament_name']);

        foreach ($tournaments as $tournament) {
            $message = $this->conflictMessage($tournament, $team->id, $requestedPlayerIds, $currentPlayerIds);
            if ($message !== null) {
                return $message;
            }
        }

        return null;
    }

    /**
     * @param  Collection<int, object{player_id: int, player_name: string, team_id: int, team_name: string}>  $conflicts
     */
    private function formatConflictMessage(Collection $conflicts, Tournament $tournament): string
    {
        $tournamentName = $tournament->tournament_name ?: 'this tournament';

        if ($conflicts->count() === 1) {
            $row = $conflicts->first();

            return sprintf(
                '%s is already on %s in %s. A player can only be on one team per tournament.',
                $row->player_name,
                $row->team_name,
                $tournamentName,
            );
        }

        $details = $conflicts
            ->map(fn ($row) => sprintf('%s (%s)', $row->player_name, $row->team_name))
            ->implode(', ');

        return sprintf(
            'The following players are already on another team in %s: %s. A player can only be on one team per tournament.',
            $tournamentName,
            $details,
        );
    }
}
