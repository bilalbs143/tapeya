<?php

namespace App\Rules;

use App\Support\Award\AwardIconSvg;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use InvalidArgumentException;

/** An uploaded category icon we can clean and keep. The model stores the cleaned version. */
class AwardIconMarkup implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        try {
            AwardIconSvg::clean(is_string($value) ? $value : '');
        } catch (InvalidArgumentException $e) {
            $fail($e->getMessage());
        }
    }
}
