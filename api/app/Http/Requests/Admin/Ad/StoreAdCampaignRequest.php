<?php

namespace App\Http\Requests\Admin\Ad;

use App\Enums\Ad\AdCampaignObjectiveEnum;
use App\Enums\Ad\AdCampaignStatusEnum;
use App\Enums\Ad\AdProductFamilyEnum;
use App\Enums\Ad\AdSurfaceEnum;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreAdCampaignRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->merge(AdTargetingRules::normalize($this->all()));
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return array_merge([
            'brand_partner_id' => ['required', 'integer', 'exists:brand_partners,id'],
            'name' => ['required', 'string', 'max:255'],
            'status' => ['required', Rule::enum(AdCampaignStatusEnum::class)],
            'objective' => ['sometimes', Rule::enum(AdCampaignObjectiveEnum::class)],
            'product_family' => ['required', Rule::enum(AdProductFamilyEnum::class)],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after:starts_at'],
            'priority' => ['sometimes', 'integer', 'min:0', 'max:100000'],
            'surfaces' => ['required', 'array', 'min:1'],
            'surfaces.*' => ['string', Rule::in(AdSurfaceEnum::values())],
            'slot_every_n' => ['sometimes', 'nullable', 'integer', 'min:3', 'max:50'],
            'max_ads_per_response' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:1'],
            'budget_notes' => ['nullable', 'string', 'max:5000'],
        ], AdTargetingRules::rules());
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $v): void {
            AdTargetingRules::rejectUnknownKeys($v);
            AdCampaignFamilyRules::validateFamilySurfaces($v);
        });
    }
}
