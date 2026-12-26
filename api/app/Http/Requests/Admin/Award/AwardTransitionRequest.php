<?php

namespace App\Http\Requests\Admin\Award;

use App\Enums\Award\AwardShowStatusEnum;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AwardTransitionRequest extends FormRequest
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
        return [
            'status' => ['required', Rule::enum(AwardShowStatusEnum::class)],
            // { "<category_id>": [nominee_id, ...] } — only for → announced.
            'winners' => ['sometimes', 'array'],
            'winners.*' => ['array'],
            'winners.*.*' => ['integer'],
        ];
    }
}
