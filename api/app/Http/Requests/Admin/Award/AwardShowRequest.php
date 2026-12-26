<?php

namespace App\Http\Requests\Admin\Award;

use App\Enums\Award\AwardSectionTypeEnum;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Create (POST) and update (PATCH) a show.
 */
class AwardShowRequest extends FormRequest
{
    public const HEX_COLOR = 'regex:/^#[0-9a-fA-F]{6}$/D';

    public const THEME_KEYS = ['primary', 'secondary', 'background', 'text'];

    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $creating = $this->isMethod('post');
        $required = $creating ? 'required' : 'sometimes';

        return [
            'name' => [$required, 'string', 'max:191'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:180', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'description' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'theme' => ['sometimes', 'nullable', 'array:'.implode(',', self::THEME_KEYS)],
            'theme.*' => ['nullable', 'string', self::HEX_COLOR],
            'voting_opens_at' => ['sometimes', 'nullable', 'date'],
            'voting_closes_at' => ['sometimes', 'nullable', 'date'],
            'ceremony_enabled' => ['sometimes', 'boolean'],
            'hub_priority' => ['sometimes', 'integer', 'between:-1000,1000'],
            'sections' => ['sometimes', 'nullable', 'array', 'max:20'],
            'sections.*' => ['array:id,type,props'],
            'sections.*.id' => ['required', 'string', 'max:40', 'regex:/^[a-z0-9_-]+$/i', 'distinct'],
            'sections.*.type' => ['required', 'string', Rule::enum(AwardSectionTypeEnum::class)],
            'sections.*.props' => ['nullable', 'array'],
            'sections.*.props.title' => ['nullable', 'string', 'max:191'],
            'sections.*.props.body' => ['nullable', 'string', 'max:20000'],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator) {
                // On PATCH a missing side falls back to the stored value.
                $show = $this->route('show');
                $opens = $this->exists('voting_opens_at') ? $this->input('voting_opens_at') : $show?->voting_opens_at;
                $closes = $this->exists('voting_closes_at') ? $this->input('voting_closes_at') : $show?->voting_closes_at;
                if ($opens && $closes && Carbon::parse($closes)->lte(Carbon::parse($opens))) {
                    $validator->errors()->add('voting_closes_at', 'Voting must close after it opens.');
                }

                foreach ((array) $this->input('sections', []) as $i => $section) {
                    if (($section['type'] ?? null) === AwardSectionTypeEnum::RICH_TEXT->value
                        && trim((string) ($section['props']['body'] ?? '')) === '') {
                        $validator->errors()->add("sections.$i.props.body", 'Rich text sections need a body.');
                    }
                }
            },
        ];
    }
}
