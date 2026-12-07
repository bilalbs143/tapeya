<?php

namespace App\Builders;

use App\Enums\User\RoleGuardEnum;
use App\Enums\User\UserTypeEnum;
use Illuminate\Database\Eloquent\Builder;

class UserBuilder extends Builder
{
    public function admin(): static
    {
        $this->where('type', UserTypeEnum::ADMINISTRATOR);

        return $this;
    }

    public function user(): static
    {
        $this->where('type', UserTypeEnum::USER);

        return $this;
    }

    /**
     * Backoffice staff roster: platform administrators or accounts with any admin-guard role.
     */
    public function backoffice(): static
    {
        $this->where(function (Builder $q) {
            $q->where('type', UserTypeEnum::ADMINISTRATOR)
                ->orWhereHas('roles', fn (Builder $roles) => $roles->where('roles.guard', RoleGuardEnum::ADMIN->value));
        });

        return $this;
    }

    /**
     * App player registry: type=user accounts that are not backoffice staff.
     */
    public function player(): static
    {
        $this->where('type', UserTypeEnum::USER)
            ->whereDoesntHave('roles', fn (Builder $roles) => $roles->where('roles.guard', RoleGuardEnum::ADMIN->value));

        return $this;
    }

    public function search(?string $query): static
    {
        if (! $query) {
            return $this;
        }

        $safe = '%'.addcslashes(mb_strtolower($query), '%_\\').'%';
        // Require enough digits so a stray "2" in "e2e" does not become LIKE '%2%'
        // and match nearly every phone (which then blows out tournament free-search).
        $digits = preg_replace('/\D/', '', $query) ?? '';
        $phoneLike = strlen($digits) >= 3 ? '%'.$digits.'%' : null;
        $phoneExpr = "REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') LIKE ?";

        $this->where(function (Builder $q) use ($safe, $phoneLike, $phoneExpr) {
            $q->whereRaw('LOWER(name) LIKE ?', [$safe])
                ->orWhereRaw("LOWER(COALESCE(nickname, '')) LIKE ?", [$safe])
                ->orWhereRaw('LOWER(email) LIKE ?', [$safe]);
            if ($phoneLike !== null) {
                $q->orWhereRaw($phoneExpr, [$phoneLike]);
            }
        });

        return $this;
    }
}
