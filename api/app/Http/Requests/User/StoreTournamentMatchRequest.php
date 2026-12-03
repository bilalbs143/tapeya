<?php

namespace App\Http\Requests\User;

use Illuminate\Foundation\Http\FormRequest;

class StoreTournamentMatchRequest extends FormRequest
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
            'home_team_id' => ['required', 'integer', 'exists:teams,id'],
            'away_team_id' => ['required', 'integer', 'different:home_team_id', 'exists:teams,id'],
            'match_date' => ['required', 'date'],
            'match_time' => ['required', 'date_format:H:i'],
            // Omitted → tournament defaults (see TournamentMatchSchedulingService::schedule).
            'venue_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'players_per_side' => ['sometimes', 'nullable', 'integer', 'min:2', 'max:20'],
            'overs' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:255'],
            'group_index' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:16'],
            'is_knockout' => ['sometimes', 'boolean'],
        ];
    }
}
