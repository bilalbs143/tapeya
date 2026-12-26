<?php

namespace App\Http\Requests\Admin\Award;

use App\Enums\Award\AwardCategoryIconEnum;
use App\Enums\Award\AwardDecisionModeEnum;
use App\Rules\AwardIconMarkup;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AwardCategoryRequest extends FormRequest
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
            'title' => [$required, 'string', 'max:191'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            // Null: the app picks one from the title.
            'icon' => ['sometimes', 'nullable', Rule::enum(AwardCategoryIconEnum::class)],
            'icon_svg' => ['nullable', 'required_if:icon,custom', 'string', new AwardIconMarkup],
            // Null: the app gives one by position in the show.
            'color' => ['sometimes', 'nullable', 'string', AwardShowRequest::HEX_COLOR],
            'decision_mode' => [$required, Rule::enum(AwardDecisionModeEnum::class)],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ['icon_svg.required_if' => 'Upload an SVG icon, or pick another icon.'];
    }
}
