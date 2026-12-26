<?php

namespace App\Http\Requests\Admin\Award;

use Illuminate\Foundation\Http\FormRequest;

class AwardSponsorRequest extends FormRequest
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
        $required = $this->isMethod('post') ? 'required' : 'sometimes';

        return [
            'name' => [$required, 'string', 'max:191'],
            'url' => ['sometimes', 'nullable', 'url:http,https', 'max:2048'],
            // Must belong to the same show — checked in the controller.
            'category_id' => ['sometimes', 'nullable', 'integer'],
        ];
    }
}
