<?php

namespace App\Services\Tournament;

use App\Enums\Event\MatchKindEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Models\Team;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Round-robin fixtures per group (single table = one group). Uses the circle method so each
 * round has every team at most once, then lays rounds onto day × time slots in order.
 * Pairs that already have a (non-cancelled) fixture are skipped, so it is safe to re-run.
 */
final class FixtureGeneratorService
{
    /**
     * Teams the group-stage generator leaves out because they have no group yet.
     *
     * @return list<array{id: int, name: string}>
     */
    public function ungroupedTeams(Tournament $tournament): array
    {
        if ((int) ($tournament->number_of_groups ?? 1) <= 1) {
            return [];
        }

        return $tournament->teams()->get(['teams.id', 'teams.name'])
            ->filter(fn (Team $t) => (int) ($t->pivot->group_index ?? 0) < 1)
            ->map(fn (Team $t) => ['id' => (int) $t->id, 'name' => (string) $t->name])
            ->values()
            ->all();
    }

    /**
     * @param  list<string>  $times  `H:i` slots per day, in order
     * @return list<array{home_team_id: int, away_team_id: int, home_name: string, away_name: string, group_index: ?int, match_date: string, match_time: string}>
     */
    public function plan(Tournament $tournament, string $startDate, array $times): array
    {
        $teams = $tournament->teams()->get(['teams.id', 'teams.name']);
        $groupCount = max(1, (int) ($tournament->number_of_groups ?? 1));

        $existing = $this->existingPairs($tournament);

        /** @var array<int, list<list<array{0: Team, 1: Team}>>> $roundsByGroup */
        $roundsByGroup = [];
        if ($groupCount > 1) {
            foreach ($teams->groupBy(fn (Team $t) => (int) ($t->pivot->group_index ?? 0)) as $group => $members) {
                if ($group < 1) {
                    continue; // unassigned teams can't be placed in a group stage
                }
                $roundsByGroup[$group] = $this->rounds($members->values());
            }
            ksort($roundsByGroup);
        } else {
            $roundsByGroup[0] = $this->rounds($teams->values());
        }

        // Interleave groups round by round: A-r1, B-r1, A-r2, B-r2 …
        $ordered = [];
        $maxRounds = $roundsByGroup === [] ? 0 : max(array_map('count', $roundsByGroup));
        for ($r = 0; $r < $maxRounds; $r++) {
            foreach ($roundsByGroup as $group => $rounds) {
                foreach ($rounds[$r] ?? [] as [$home, $away]) {
                    $key = $this->pairKey((int) $home->id, (int) $away->id);
                    if (isset($existing[$key])) {
                        continue;
                    }
                    $existing[$key] = true;
                    $ordered[] = [$home, $away, $group > 0 ? $group : null];
                }
            }
        }

        $times = array_values(array_filter($times, fn ($t) => is_string($t) && preg_match('/^\d{2}:\d{2}$/', $t)));
        if ($times === []) {
            $times = ['10:00'];
        }
        $perDay = count($times);
        $day = CarbonImmutable::parse($startDate);

        $plan = [];
        foreach ($ordered as $i => [$home, $away, $group]) {
            $plan[] = [
                'home_team_id' => (int) $home->id,
                'away_team_id' => (int) $away->id,
                'home_name' => (string) $home->name,
                'away_name' => (string) $away->name,
                'group_index' => $group,
                'match_date' => $day->addDays(intdiv($i, $perDay))->toDateString(),
                'match_time' => $times[$i % $perDay],
            ];
        }

        return $plan;
    }

    /**
     * @param  list<array{home_team_id: int, away_team_id: int, group_index: ?int, match_date: string, match_time: string}>  $plan
     */
    public function create(Tournament $tournament, array $plan): int
    {
        if ($plan === []) {
            return 0;
        }

        $overs = $tournament->default_overs ?? TournamentMatchSchedulingService::FALLBACK_OVERS;
        $players = $tournament->default_players_per_side ?? TournamentMatchSchedulingService::FALLBACK_PLAYERS_PER_SIDE;

        DB::transaction(function () use ($tournament, $plan, $overs, $players) {
            foreach ($plan as $row) {
                TournamentMatch::create([
                    'kind' => MatchKindEnum::TOURNAMENT,
                    'tournament_id' => $tournament->id,
                    'group_index' => $row['group_index'],
                    'home_team_id' => $row['home_team_id'],
                    'away_team_id' => $row['away_team_id'],
                    'match_date' => $row['match_date'],
                    'match_time' => $row['match_time'],
                    'venue_name' => $tournament->venue_name,
                    'players_per_side' => $players,
                    'overs' => $overs,
                    'status' => MatchStatusEnum::SCHEDULED->value,
                ]);
            }
        });

        return count($plan);
    }

    /**
     * Circle method: fix the first team, rotate the rest. Odd counts get a bye (null) that is skipped.
     *
     * @param  Collection<int, Team>  $teams
     * @return list<list<array{0: Team, 1: Team}>>
     */
    private function rounds(Collection $teams): array
    {
        $list = $teams->all();
        if (count($list) < 2) {
            return [];
        }
        if (count($list) % 2 === 1) {
            $list[] = null;
        }
        $n = count($list);
        $rounds = [];
        for ($r = 0; $r < $n - 1; $r++) {
            $round = [];
            for ($i = 0; $i < $n / 2; $i++) {
                $a = $list[$i];
                $b = $list[$n - 1 - $i];
                if ($a === null || $b === null) {
                    continue;
                }
                // Alternate home/away by round so the fixed team isn't always at home.
                $round[] = ($r + $i) % 2 === 0 ? [$a, $b] : [$b, $a];
            }
            $rounds[] = $round;
            // Rotate all but the first.
            $fixed = array_shift($list);
            $last = array_pop($list);
            array_unshift($list, $last);
            array_unshift($list, $fixed);
        }

        return $rounds;
    }

    /** @return array<string, true> */
    private function existingPairs(Tournament $tournament): array
    {
        $pairs = [];
        $tournament->matches()
            ->where('status', '!=', MatchStatusEnum::CANCELLED->value)
            ->get(['home_team_id', 'away_team_id'])
            ->each(function (TournamentMatch $m) use (&$pairs) {
                $pairs[$this->pairKey((int) $m->home_team_id, (int) $m->away_team_id)] = true;
            });

        return $pairs;
    }

    private function pairKey(int $a, int $b): string
    {
        return min($a, $b).'-'.max($a, $b);
    }
}
