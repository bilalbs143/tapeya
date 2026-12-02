<?php

namespace App\Http\Requests\Admin\Ad;

use App\Enums\Post\PostBackgroundId;
use App\Enums\Post\PostTypeEnum;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class ComposeBrandPostRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator) {
            $partner = $this->route('brand_partner');
            if ($partner && ! $partner->user_id) {
                $validator->errors()->add('brand_partner', 'Brand partner must be linked to a user account before composing.');
            }
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $type = $this->input('type');

        $rules = [
            'type' => ['required', Rule::in([
                PostTypeEnum::Text->value,
                PostTypeEnum::Image->value,
                PostTypeEnum::Video->value,
            ])],
            'body' => ['nullable', 'string', 'max:5000'],
            'title' => ['nullable', 'string', 'max:255'],
            'background_id' => ['nullable', 'string', Rule::in(PostBackgroundId::inputValues())],
            'client_duration_ms' => ['nullable', 'integer', 'min:1'],
        ];

        if ($type === PostTypeEnum::Text->value) {
            $rules['body'] = ['required', 'string', 'max:5000'];
        }

        if ($type === PostTypeEnum::Image->value) {
            $rules['images'] = ['required', 'array', 'min:1', 'max:1'];
            $rules['images.*'] = ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240'];
        }

        if ($type === PostTypeEnum::Video->value) {
            // Single-file admin upload (not client multipart).
            $rules['video'] = ['required', 'file', 'mimetypes:video/mp4,video/quicktime,video/webm', 'max:512000'];
        }

        return $rules;
    }

    protected function prepareForValidation(): void
    {
        if ($this->input('type') !== PostTypeEnum::Text->value) {
            $this->merge(['background_id' => null]);
        }
    }
}
