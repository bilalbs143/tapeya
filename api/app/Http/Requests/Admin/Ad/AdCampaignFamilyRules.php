<?php

namespace App\Http\Requests\Admin\Ad;

use App\Enums\Ad\AdProductFamilyEnum;
use App\Enums\Ad\AdSurfaceEnum;
use App\Models\AdCampaign;
use Illuminate\Validation\Validator;

final class AdCampaignFamilyRules
{
    /**
     * Ensure every surface belongs to product_family.
     * Surfaces remain source of truth; family must match them.
     */
    public static function validateFamilySurfaces(Validator $validator, ?AdCampaign $existing = null): void
    {
        $data = $validator->getData();

        $familyRaw = $data['product_family'] ?? $existing?->product_family?->value;
        $surfaces = array_key_exists('surfaces', $data)
            ? $data['surfaces']
            : $existing?->surfaces;

        $touchingFamilyOrSurfaces = array_key_exists('product_family', $data)
            || array_key_exists('surfaces', $data);

        if (! $touchingFamilyOrSurfaces && $existing === null) {
            return;
        }

        // Create path always requires both; update only when either is present.
        if ($existing === null && (! is_string($familyRaw) || $familyRaw === '')) {
            if (is_array($surfaces)) {
                $validator->errors()->add('product_family', 'Product family is required when setting surfaces.');
            }

            return;
        }

        if (! is_string($familyRaw) || $familyRaw === '') {
            return;
        }

        $family = AdProductFamilyEnum::tryFrom($familyRaw);
        if (! $family) {
            return;
        }

        if (! is_array($surfaces) || $surfaces === []) {
            return;
        }

        $allowed = AdSurfaceEnum::valuesForFamily($family);
        foreach ($surfaces as $index => $surface) {
            if (! is_string($surface)) {
                continue;
            }
            if (! in_array($surface, $allowed, true)) {
                $validator->errors()->add(
                    "surfaces.{$index}",
                    "Surface [{$surface}] is not valid for product family [{$family->value}].",
                );
            }
        }
    }
}
