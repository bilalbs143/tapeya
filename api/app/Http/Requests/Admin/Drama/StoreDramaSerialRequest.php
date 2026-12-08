<?php

namespace App\Http\Requests\Admin\Drama;

use Illuminate\Foundation\Http\FormRequest;

class StoreDramaSerialRequest extends FormRequest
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
            'title' => ['required', 'string', 'max:255'],
            'provider' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:5000'],
            'is_active' => ['nullable', 'boolean'],
            'ads_allowed' => ['nullable', 'boolean'],
        ];
    }
}
