<?php

namespace Tests\Feature\Award;

use App\Enums\Award\AwardDecisionModeEnum;
use App\Enums\Award\AwardShowStatusEnum;
use App\Enums\User\AdminRoleEnum;
use App\Enums\User\RoleGuardEnum;
use App\Enums\User\UserStatusEnum;
use App\Enums\User\UserTypeEnum;
use App\Models\AwardCategory;
use App\Models\AwardNominee;
use App\Models\AwardShow;
use App\Models\Role;
use App\Models\User;

trait BuildsAwardShows
{
    protected function admin(): User
    {
        return User::factory()->create(['type' => UserTypeEnum::ADMINISTRATOR, 'status' => UserStatusEnum::ACTIVE]);
    }

    protected function fan(array $attrs = []): User
    {
        return User::factory()->create([
            'type' => UserTypeEnum::USER,
            'status' => UserStatusEnum::ACTIVE,
            ...$attrs,
        ]);
    }

    protected function broadcastOperator(): User
    {
        $role = Role::query()->firstOrCreate(
            ['slug' => AdminRoleEnum::BROADCASTER->value, 'guard' => RoleGuardEnum::ADMIN->value],
            ['name' => 'Broadcast Operator'],
        );
        $operator = $this->fan();
        $operator->roles()->syncWithoutDetaching([$role->id]);

        return $operator;
    }

    protected function inProduction(): void
    {
        $this->app->detectEnvironment(fn () => 'production');
    }

    protected function makeShow(array $attrs = []): AwardShow
    {
        static $n = 0;
        $n++;

        return AwardShow::create([
            'name' => "Fan Awards {$n}",
            'slug' => "fan-awards-{$n}",
            'status' => AwardShowStatusEnum::DRAFT,
            ...$attrs,
        ]);
    }

    protected function makeCategory(AwardShow $show, AwardDecisionModeEnum $mode = AwardDecisionModeEnum::FAN_VOTE, array $attrs = []): AwardCategory
    {
        return $show->categories()->create([
            'title' => 'Category '.($show->categories()->count() + 1),
            'decision_mode' => $mode,
            'sort_order' => $show->categories()->count() + 1,
            ...$attrs,
        ]);
    }

    protected function nominate(AwardCategory $category, ?User $user = null): AwardNominee
    {
        return $category->nominees()->create([
            'user_id' => ($user ?? $this->fan())->id,
            'sort_order' => $category->nominees()->count() + 1,
        ]);
    }

    /**
     * A show with one fan_vote category (2 nominees) at the given status.
     *
     * @return array{0: AwardShow, 1: AwardCategory, 2: AwardNominee, 3: AwardNominee}
     */
    protected function votingShow(AwardShowStatusEnum $status = AwardShowStatusEnum::VOTING_OPEN): array
    {
        $show = $this->makeShow(['status' => $status]);
        $category = $this->makeCategory($show);
        $a = $this->nominate($category);
        $b = $this->nominate($category);

        return [$show, $category, $a, $b];
    }

    /**
     * @return array<string, string>
     */
    protected function appHeaders(string $device = 'device-1', string $platform = 'android'): array
    {
        return ['X-Platform' => $platform, 'X-Device-Id' => $device];
    }
}
