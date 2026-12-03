<?php

namespace App\Services\Tournament;

use App\Models\Team;
use App\Models\Tournament;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Effective tournament squads: `tournament_team_players` when the team has saved its own squad
 * for this tournament (`tournament_team.has_own_squad`), otherwise the club roster (`team_user`).
 * Editing a squad in one tournament never changes another tournament or the club roster.
 */
final class TournamentSquadService
{
    /**
     * Rows (tournament_id, team_id, user_id) of every effective tournament squad.
     */
    public function effectiveRosterQuery(): Builder
    {
        $own = DB::table('tournament_team_players as ttp')
            ->join('tournament_team as tt', function ($join) {
                $join->on('tt.tournament_id', '=', 'ttp.tournament_id')
                    ->on('tt.team_id', '=', 'ttp.team_id');
            })
            ->where('tt.has_own_squad', true)
            ->select(['ttp.tournament_id', 'ttp.team_id', 'ttp.user_id']);

        $club = DB::table('tournament_team as tt')
            ->join('team_user as tu', 'tu.team_id', '=', 'tt.team_id')
            ->where('tt.has_own_squad', false)
            ->select(['tt.tournament_id', 'tt.team_id', 'tu.user_id']);

        return DB::query()->fromSub($own->unionAll($club), 'roster');
    }

    public function isAttached(Tournament $tournament, Team $team): bool
    {
        return $tournament->teams()->where('teams.id', $team->id)->exists();
    }

    public function hasOwnSquad(Tournament $tournament, Team $team): bool
    {
        return (bool) DB::table('tournament_team')
            ->where('tournament_id', $tournament->id)
            ->where('team_id', $team->id)
            ->value('has_own_squad');
    }

    /**
     * Drop this tournament's own squad so the team follows its club roster again.
     */
    public function resetToClubRoster(Tournament $tournament, Team $team): void
    {
        DB::transaction(function () use ($tournament, $team) {
            DB::table('tournament_team_players')
                ->where('tournament_id', $tournament->id)
                ->where('team_id', $team->id)
                ->delete();
            DB::table('tournament_team')
                ->where('tournament_id', $tournament->id)
                ->where('team_id', $team->id)
                ->update(['has_own_squad' => false]);
        });
    }

    /** @return list<int> */
    public function playerIds(Tournament $tournament, Team $team): array
    {
        return $this->effectiveRosterQuery()
            ->where('roster.tournament_id', $tournament->id)
            ->where('roster.team_id', $team->id)
            ->pluck('roster.user_id')
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();
    }

    /** @return array<int, int> team_id => squad size */
    public function countsByTeam(Tournament $tournament): array
    {
        return $this->effectiveRosterQuery()
            ->where('roster.tournament_id', $tournament->id)
            ->groupBy('roster.team_id')
            ->selectRaw('roster.team_id, COUNT(DISTINCT roster.user_id) as n')
            ->pluck('n', 'roster.team_id')
            ->mapWithKeys(fn ($n, $teamId) => [(int) $teamId => (int) $n])
            ->all();
    }

    /**
     * Replace this tournament's squad for the team. The club roster is untouched.
     *
     * @param  list<int>  $playerIds
     */
    public function save(Tournament $tournament, Team $team, array $playerIds): void
    {
        $playerIds = array_values(array_unique(array_map('intval', $playerIds)));

        DB::transaction(function () use ($tournament, $team, $playerIds) {
            DB::table('tournament_team_players')
                ->where('tournament_id', $tournament->id)
                ->where('team_id', $team->id)
                ->delete();

            $now = now();
            DB::table('tournament_team_players')->insert(array_map(fn (int $uid) => [
                'tournament_id' => $tournament->id,
                'team_id' => $team->id,
                'user_id' => $uid,
                'created_at' => $now,
                'updated_at' => $now,
            ], $playerIds));

            DB::table('tournament_team')
                ->where('tournament_id', $tournament->id)
                ->where('team_id', $team->id)
                ->update(['has_own_squad' => true]);
        });
    }
}
