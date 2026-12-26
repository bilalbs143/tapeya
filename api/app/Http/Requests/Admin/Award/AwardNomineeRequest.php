<?php

namespace App\Http\Requests\Admin\Award;

use App\Enums\User\UserTypeEnum;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AwardNomineeRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        if ($this->isMethod('post')) {
            return [
                'user_id' => [
                    'required',
                    'integer',
                    Rule::exists(User::class, 'id')
                        ->whereNull('deleted_at')
                        ->where('type', UserTypeEnum::USER->value),
                ],
            ];
        }

        return [
            'opted_out' => ['required', 'boolean'],
        ];
    }

    public function messages(): array
    {
        return [
            'user_id.exists' => 'Nominees must be existing Tapeya users. Add them as a player first.',
        ];
    }
}
