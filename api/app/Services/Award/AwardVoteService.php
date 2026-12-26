<?php

namespace App\Services\Award;

use App\Enums\Award\AwardDecisionModeEnum;
use App\Enums\User\UserStatusEnum;
use App\Enums\User\UserTypeEnum;
use App\Models\AwardCategory;
use App\Models\AwardNominee;
use App\Models\AwardShow;
use App\Models\AwardVote;
use App\Models\User;
use App\Utils\Services\OtpService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Fan voting (docs/FAN_AWARDS_DESIGN.md §7).
 *
 * Eligibility: user type, active status (OTP-only login means every signed-in user has a
 * verified phone), not a test phone, native app. Auto-engagement never casts votes, so its
 * user pool is deliberately NOT an eligibility filter (it covers ~80% of real users).
 *
 * Uniqueness: one vote per user per category and one per device per category, enforced by
 * unique indexes; a duplicate-key error becomes a 409.
 */
final class AwardVoteService
{
    public const TYPE_USER_EXISTS = 'AWARD_VOTE_USER_EXISTS';

    public const TYPE_DEVICE_EXISTS = 'AWARD_VOTE_DEVICE_EXISTS';

    public const TYPE_NOT_ALLOWED = 'AWARD_VOTE_NOT_ALLOWED';

    private const NATIVE_PLATFORMS = ['ios', 'android'];

    public function __construct(private readonly OtpService $otp) {}

    /** Production must have its own salt; elsewhere votes fall back to the app key. */
    public static function deviceSaltMissing(): bool
    {
        return app()->isProduction() && (string) config('awards.device_salt') === '';
    }

    /**
     * Why this user cannot vote in the show right now, or null when they can.
     * Device id is checked separately (only known on the vote request).
     */
    public function ineligibilityReason(AwardShow $show, User $user, ?string $platform): ?string
    {
        if (! $show->isVotingWindowOpen()) {
            return 'voting_closed';
        }
        if (! in_array(strtolower((string) $platform), $this->votePlatforms(), true)) {
            return 'app_required';
        }

        return $this->accountIneligibilityReason($user);
    }

    /** @return list<string> */
    private function votePlatforms(): array
    {
        return app()->isProduction() ? self::NATIVE_PLATFORMS : config('awards.vote_platforms');
    }

    private function accountIneligibilityReason(User $user): ?string
    {
        if ($user->type !== UserTypeEnum::USER) {
            return 'account_not_eligible';
        }
        if ($user->status !== UserStatusEnum::ACTIVE) {
            return 'account_inactive';
        }
        $testAccountsMayVote = config('awards.allow_test_accounts') && ! app()->isProduction();
        if (! $testAccountsMayVote && $user->phone && $this->otp->isTestOtpPhone((string) $user->phone)) {
            return 'account_not_eligible';
        }

        return null;
    }

    public function deviceKey(string $deviceId): string
    {
        if (self::deviceSaltMissing()) {
            throw new RuntimeException('AWARDS_DEVICE_SALT is not configured.');
        }
        $salt = (string) config('awards.device_salt') ?: (string) config('app.key');

        return hash_hmac('sha256', 'award:'.$deviceId, $salt);
    }

    /**
     * @throws AwardVoteRejected
     */
    public function cast(
        AwardShow $show,
        AwardCategory $category,
        int $nomineeId,
        User $user,
        ?string $platform,
        ?string $deviceId,
    ): AwardVote {
        if ($category->show_id !== $show->id) {
            throw new AwardVoteRejected(self::TYPE_NOT_ALLOWED, 'category_not_found', 'Category not found in this show.');
        }

        if (! $category->isFanVote()) {
            throw new AwardVoteRejected(self::TYPE_NOT_ALLOWED, 'not_fan_vote', 'This category is not decided by fan vote.');
        }

        $reason = $this->ineligibilityReason($show, $user, $platform);
        if ($reason !== null) {
            throw new AwardVoteRejected(self::TYPE_NOT_ALLOWED, $reason, $this->messageFor($reason));
        }

        $deviceId = trim((string) $deviceId);
        if ($deviceId === '' || strlen($deviceId) > 255) {
            throw new AwardVoteRejected(self::TYPE_NOT_ALLOWED, 'device_id_required', $this->messageFor('device_id_required'));
        }

        $nominee = AwardNominee::query()
            ->where('id', $nomineeId)
            ->where('category_id', $category->id)
            ->first();
        if ($nominee === null || $nominee->isOptedOut()) {
            throw new AwardVoteRejected(self::TYPE_NOT_ALLOWED, 'nominee_unavailable', 'This nominee is not on the ballot.');
        }

        $existing = $this->existingVote($category, $user);
        if ($existing !== null) {
            throw new AwardVoteRejected(self::TYPE_USER_EXISTS, 'already_voted', 'You have already voted in this category.', $existing);
        }

        $deviceKey = $this->deviceKey($deviceId);

        try {
            // Savepoint: on Postgres a failed insert would otherwise poison an outer transaction.
            return DB::transaction(function () use ($show, $category, $nominee, $user, $deviceKey, $platform) {
                // Closing voting locks the show row, so no vote lands after it. Shared: voters don't queue on each other.
                if (! AwardShow::query()->sharedLock()->findOrFail($show->id)->isVotingWindowOpen()) {
                    throw new AwardVoteRejected(self::TYPE_NOT_ALLOWED, 'voting_closed', $this->messageFor('voting_closed'));
                }

                return AwardVote::create([
                    'category_id' => $category->id,
                    'nominee_id' => $nominee->id,
                    'user_id' => $user->id,
                    'device_key' => $deviceKey,
                    'weight' => 1,
                    'platform' => strtolower((string) $platform),
                ]);
            });
        } catch (UniqueConstraintViolationException) {
            // Lost a race, or the device already voted. Work out which.
            $existing = $this->existingVote($category, $user);
            if ($existing !== null) {
                throw new AwardVoteRejected(self::TYPE_USER_EXISTS, 'already_voted', 'You have already voted in this category.', $existing);
            }

            throw new AwardVoteRejected(self::TYPE_DEVICE_EXISTS, 'device_already_voted', 'This device has already been used to vote in this category.');
        }
    }

    public function existingVote(AwardCategory $category, User $user): ?AwardVote
    {
        return AwardVote::query()
            ->where('category_id', $category->id)
            ->where('user_id', $user->id)
            ->first();
    }

    /**
     * category id → nominee id the user voted for, in this show.
     *
     * @return array<int, int>
     */
    public function votesByCategory(AwardShow $show, User $user): array
    {
        return AwardVote::query()
            ->where('user_id', $user->id)
            ->whereIn('category_id', $show->categories()->select('id'))
            ->pluck('nominee_id', 'category_id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    /**
     * How far this user is through each show's ballot, by slug. Shows without fan vote categories are left out.
     *
     * @param  list<string>  $slugs
     * @return array<string, array{voted: int, total: int}>
     */
    public function ballotProgress(array $slugs, User $user): array
    {
        if ($slugs === []) {
            return [];
        }

        return AwardCategory::query()
            ->join('award_shows', 'award_shows.id', '=', 'award_categories.show_id')
            // At most one vote per user per category, so the join never repeats a category.
            ->leftJoin('award_votes', fn ($join) => $join
                ->on('award_votes.category_id', '=', 'award_categories.id')
                ->where('award_votes.user_id', $user->id))
            ->whereIn('award_shows.slug', $slugs)
            ->where('award_categories.decision_mode', AwardDecisionModeEnum::FAN_VOTE->value)
            ->groupBy('award_shows.slug')
            ->selectRaw('award_shows.slug, COUNT(*) AS total, COUNT(award_votes.id) AS voted')
            ->toBase()
            ->get()
            ->mapWithKeys(fn ($row) => [$row->slug => ['voted' => (int) $row->voted, 'total' => (int) $row->total]])
            ->all();
    }

    public function messageFor(string $reason): string
    {
        return match ($reason) {
            'voting_closed' => 'Voting is not open.',
            'app_required' => 'Voting is available in the Tapeya app.',
            'account_inactive' => 'Your account is not active.',
            'account_not_eligible' => 'This account cannot vote.',
            'device_id_required' => 'Update the Tapeya app to vote.',
            default => 'You cannot vote right now.',
        };
    }
}
