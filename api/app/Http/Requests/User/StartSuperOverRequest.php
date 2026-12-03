<?php

namespace App\Http\Requests\User;

use App\Services\SuperOver\SuperOverService;
use Illuminate\Foundation\Http\FormRequest;

class StartSuperOverRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /**
     * Wickets are checked against the match's side size in {@see SuperOverService::start()}.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'balls' => ['required', 'integer', 'min:'.SuperOverService::MIN_BALLS, 'max:'.SuperOverService::MAX_BALLS],
            'wickets' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'batting_first_team_id' => ['required', 'integer'],
        ];
    }
}
