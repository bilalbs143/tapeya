<?php

namespace App\Services\Tournament;

use App\Enums\Common\StatusEnum;
use App\Enums\Tournament\TournamentTypeEnum;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Validation\ValidationException;

/**
 * Creates tournaments with sensible defaults for simplified app onboarding.
 */
final class TournamentCreationService
{
    /**
     * @param  array<string, mixed>  $input
     */
    public function createForUser(User $user, array $input): Tournament
    {
        $today = now()->startOfDay();
        $type = TournamentTypeEnum::tryFrom((string) ($input['tournament_type'] ?? ''))
            ?? TournamentTypeEnum::OPEN_TOURNAMENT;

        return Tournament::query()->create([
            'organizer_id' => $user->id,
            'created_by' => $user->id,
            'tournament_name' => $input['tournament_name'],
            'short_name' => $input['short_name'] ?? null,
            'tournament_type' => $type,
            'venue_name' => $input['venue_name'] ?? 'TBD',
            'start_date' => $input['start_date'] ?? $today->toDateString(),
            'end_date' => $input['end_date'] ?? $today->copy()->addDays(30)->toDateString(),
            'number_of_teams' => (int) ($input['number_of_teams'] ?? 8),
            'number_of_groups' => (int) ($input['number_of_groups'] ?? 1),
            'default_overs' => $input['default_overs'] ?? null,
            'default_players_per_side' => $input['default_players_per_side'] ?? null,
            'country' => $input['country'] ?? null,
            'city' => $input['city'],
            'status' => StatusEnum::ACTIVE,
            'prize' => $input['prize'] ?? null,
        ]);
    }

    /**
     * @param  array<string, mixed>  $input
     */
    public function applyAdminDefaults(array $input): array
    {
        $today = now()->startOfDay();

        $input['venue_name'] = $input['venue_name'] ?? 'TBD';
        $input['start_date'] = $input['start_date'] ?? $today->toDateString();
        $input['end_date'] = $input['end_date'] ?? $today->copy()->addDays(30)->toDateString();
        $input['number_of_groups'] = $input['number_of_groups'] ?? 1;
        $input['tournament_type'] = $input['tournament_type']
            ?? TournamentTypeEnum::OPEN_TOURNAMENT->value;

        return $input;
    }

    /**
     * Organizer edit. Cap can't drop below attached teams; groups are fixed once fixtures exist
     * or when teams already sit in a group that would disappear.
     *
     * @param  array<string, mixed>  $input
     *
     * @throws ValidationException
     */
    public function updateForOrganizer(Tournament $tournament, array $input): Tournament
    {
        $teamsCount = $tournament->teams()->count();

        if (array_key_exists('number_of_teams', $input) && (int) $input['number_of_teams'] < $teamsCount) {
            throw ValidationException::withMessages([
                'number_of_teams' => "{$teamsCount} teams are already in — remove some before lowering the cap.",
            ]);
        }

        if (array_key_exists('number_of_groups', $input)
            && (int) $input['number_of_groups'] !== (int) ($tournament->number_of_groups ?? 1)) {
            if ($tournament->matches()->exists()) {
                throw ValidationException::withMessages([
                    'number_of_groups' => 'Groups are locked once fixtures exist.',
                ]);
            }
            $highestGroup = (int) $tournament->teams()->max('tournament_team.group_index');
            if ($highestGroup > (int) $input['number_of_groups']) {
                throw ValidationException::withMessages([
                    'number_of_groups' => 'Move teams out of the groups you are removing first.',
                ]);
            }
        }

        if (isset($input['start_date']) && ! isset($input['end_date']) && $tournament->end_date !== null
            && $input['start_date'] > $tournament->end_date->format('Y-m-d')) {
            throw ValidationException::withMessages(['start_date' => "Start date can't be after the end date."]);
        }
        if (isset($input['end_date']) && ! isset($input['start_date']) && $tournament->start_date !== null
            && $input['end_date'] < $tournament->start_date->format('Y-m-d')) {
            throw ValidationException::withMessages(['end_date' => "End date can't be before the start date."]);
        }

        $tournament->update($input);

        return $tournament->refresh();
    }
}
