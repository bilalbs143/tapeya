<?php

namespace App\Http\Requests\User;

use Illuminate\Foundation\Http\FormRequest;

class GenerateFixturesRequest extends FormRequest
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
            'start_date' => ['required', 'date'],
            'times' => ['required', 'array', 'min:1', 'max:4'], // the sheet offers up to 4 kick-off slots a day
            'times.*' => ['required', 'date_format:H:i', 'distinct'],
            'dry_run' => ['sometimes', 'boolean'],
        ];
    }
}
