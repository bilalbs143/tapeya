<?php

namespace App\Http\Requests\Admin\Award;

use App\Enums\Award\AwardCategoryIconEnum;
use App\Enums\Award\AwardDecisionModeEnum;
use App\Enums\User\UserTypeEnum;
use App\Models\AwardShow;
use App\Models\User;
use App\Rules\AwardIconMarkup;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * The whole new show, as edited on the backoffice duplicate page. A `source_id` points at the category
 * or sponsor it came from (only used to copy its image); rows without one are new.
 */
class AwardDuplicateRequest extends FormRequest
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
            'name' => ['required', 'string', 'max:191'],
            'description' => ['nullable', 'string', 'max:5000'],
            'voting_opens_at' => ['nullable', 'date'],
            'voting_closes_at' => ['nullable', 'date'],
            'ceremony_enabled' => ['required', 'boolean'],
            'hub_priority' => ['required', 'integer', 'between:-1000,1000'],
            'copy_theme' => ['required', 'boolean'],
            'copy_sections' => ['required', 'boolean'],
            'copy_cover' => ['required', 'boolean'],
            'copy_stage_artwork' => ['required', 'boolean'],

            'categories' => ['present', 'array', 'list', 'max:100'],
            'categories.*.source_id' => ['nullable', 'integer'],
            'categories.*.title' => ['required', 'string', 'max:191'],
            'categories.*.description' => ['nullable', 'string', 'max:2000'],
            'categories.*.icon' => ['nullable', Rule::enum(AwardCategoryIconEnum::class)],
            'categories.*.icon_svg' => ['nullable', 'required_if:categories.*.icon,custom', 'string', new AwardIconMarkup],
            'categories.*.color' => ['nullable', 'string', AwardShowRequest::HEX_COLOR],
            'categories.*.decision_mode' => ['required', Rule::enum(AwardDecisionModeEnum::class)],
            'categories.*.copy_stage_artwork' => ['required', 'boolean'],
            'categories.*.user_ids' => ['present', 'array', 'list', 'max:200'],
            'categories.*.user_ids.*' => ['integer'],

            'sponsors' => ['present', 'array', 'list', 'max:100'],
            'sponsors.*.source_id' => ['nullable', 'integer'],
            'sponsors.*.name' => ['required', 'string', 'max:191'],
            'sponsors.*.url' => ['nullable', 'url:http,https', 'max:2048'],
            // Position in `categories`; null = the whole show.
            'sponsors.*.category_index' => ['nullable', 'integer', 'min:0'],
            'sponsors.*.copy_logo' => ['required', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'categories.*.title' => 'category title',
            'categories.*.description' => 'category description',
            'categories.*.decision_mode' => 'decision mode',
            'categories.*.user_ids' => 'nominee list',
            'sponsors.*.name' => 'sponsor name',
            'sponsors.*.url' => 'sponsor link',
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ['categories.*.icon_svg.required_if' => 'Upload an SVG icon, or pick another icon.'];
    }

    public function after(): array
    {
        return [
            function (Validator $validator) {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                $opens = $this->input('voting_opens_at');
                $closes = $this->input('voting_closes_at');
                if ($opens && $closes && Carbon::parse($closes)->lte(Carbon::parse($opens))) {
                    $validator->errors()->add('voting_closes_at', 'Voting must close after it opens.');
                }

                $this->checkSources($validator);
                $this->checkNominees($validator);
            },
        ];
    }

    private function checkSources(Validator $validator): void
    {
        /** @var AwardShow $source */
        $source = $this->route('show');

        foreach (['categories' => 'copy_stage_artwork', 'sponsors' => 'copy_logo'] as $list => $copyFlag) {
            $known = $source->{$list}()->pluck('id')->flip();
            foreach ($this->input($list) as $i => $row) {
                if (isset($row['source_id']) && ! $known->has((int) $row['source_id'])) {
                    $validator->errors()->add("$list.$i.source_id", 'The show changed since this page was opened. Reload and try again.');
                }
                if (! isset($row['source_id']) && filter_var($row[$copyFlag], FILTER_VALIDATE_BOOLEAN)) {
                    $validator->errors()->add("$list.$i.$copyFlag", 'A new row has no image to copy.');
                }
            }
        }

        foreach ($this->input('sponsors') as $i => $row) {
            if (isset($row['category_index']) && (int) $row['category_index'] >= count($this->input('categories'))) {
                $validator->errors()->add("sponsors.$i.category_index", "Pick a category for {$row['name']}.");
            }
        }
    }

    /** One query for every nominee; errors name the player and the category. */
    private function checkNominees(Validator $validator): void
    {
        $users = User::withTrashed()
            ->whereIn('id', collect($this->input('categories'))->pluck('user_ids')->flatten()->unique()->values())
            ->get(['id', 'name', 'nickname', 'type', 'deleted_at'])
            ->keyBy('id');

        foreach ($this->input('categories') as $i => $category) {
            if (count(array_unique(array_map('intval', $category['user_ids']))) !== count($category['user_ids'])) {
                $validator->errors()->add("categories.$i.user_ids", "{$category['title']}: a player is nominated twice.");
            }
            foreach ($category['user_ids'] as $n => $id) {
                $user = $users->get((int) $id);
                if ($user === null || $user->trashed() || $user->type !== UserTypeEnum::USER) {
                    $name = $user?->name ?: "User #$id";
                    $validator->errors()->add("categories.$i.user_ids.$n", "{$category['title']}: $name can't be nominated. Remove them and try again.");
                }
            }
        }
    }
}
