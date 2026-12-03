<?php

namespace App\Http\Requests\User;

use App\Enums\Tournament\TournamentTypeEnum;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Organizer edit — every field optional; structural limits are checked in TournamentCreationService::updateForOrganizer. */
class UpdateUserTournamentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'tournament_name' => ['sometimes', 'required', 'string', 'max:255'],
            'short_name' => ['sometimes', 'required', 'string', 'max:64'],
            'tournament_type' => ['sometimes', Rule::enum(TournamentTypeEnum::class)],
            'city' => ['sometimes', 'required', 'string', 'max:100'],
            'country' => ['sometimes', 'nullable', 'string', 'max:100'],
            'venue_name' => ['sometimes', 'required', 'string', 'max:255'],
            'start_date' => ['sometimes', 'required', 'date'],
            'end_date' => ['sometimes', 'required', 'date', 'after_or_equal:start_date'],
            'prize' => ['sometimes', 'nullable', 'string', 'max:255'],
            'number_of_teams' => ['sometimes', 'integer', 'min:2', 'max:500'],
            'number_of_groups' => ['sometimes', 'integer', 'min:1', 'max:16'],
            'default_overs' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:255'],
            'default_players_per_side' => ['sometimes', 'nullable', 'integer', 'min:2', 'max:20'],
        ];
    }
}
