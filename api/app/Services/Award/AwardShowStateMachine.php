<?php

namespace App\Services\Award;

use App\Enums\Award\AwardDecisionModeEnum;
use App\Enums\Award\AwardShowStatusEnum;
use App\Events\Award\AwardShowStatusChanged;
use App\Events\Broadcast\Award\AwardCategoryRevealed;
use App\Models\AwardCategory;
use App\Models\AwardNominee;
use App\Models\AwardShow;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Status transitions (docs/FAN_AWARDS_DESIGN.md §2):
 * draft → published → voting_open → voting_closed → announced → archived,
 * plus published → announced when the show has no fan_vote categories.
 */
final class AwardShowStateMachine
{
    public function __construct(private readonly AwardTallyService $tallies) {}

    /**
     * Statuses ops can move this show to right now (for the backoffice action bar).
     *
     * @return list<string>
     */
    public function availableTransitions(AwardShow $show): array
    {
        $hasFanVote = $show->hasFanVoteCategories();

        return array_values(array_map(
            fn (AwardShowStatusEnum $s) => $s->value,
            array_filter($show->status->nextStatuses(), function (AwardShowStatusEnum $target) use ($show, $hasFanVote) {
                if ($show->status === AwardShowStatusEnum::PUBLISHED) {
                    return $target === AwardShowStatusEnum::VOTING_OPEN ? $hasFanVote : ! $hasFanVote;
                }

                return true;
            }),
        ));
    }

    /**
     * @param  array<int|string, list<int>>  $winners  only for → announced
     */
    public function transition(AwardShow $show, AwardShowStatusEnum $target, array $winners = []): AwardShow
    {
        [$updated, $from] = DB::transaction(function () use ($show, $target, $winners) {
            /** @var AwardShow $locked */
            $locked = AwardShow::query()->lockForUpdate()->findOrFail($show->id);
            $from = $locked->status;

            if (! in_array($target, $from->nextStatuses(), true)) {
                throw new AwardRuleException("Cannot move a show from {$from->label()} to {$target->label()}.");
            }

            match ($target) {
                AwardShowStatusEnum::PUBLISHED => $this->toPublished($locked),
                AwardShowStatusEnum::VOTING_OPEN => $this->toVotingOpen($locked),
                AwardShowStatusEnum::VOTING_CLOSED => $this->toVotingClosed($locked),
                AwardShowStatusEnum::ANNOUNCED => $this->toAnnounced($locked, $winners),
                AwardShowStatusEnum::ARCHIVED => $this->toArchived($locked),
                default => throw new AwardRuleException('Unsupported transition.'),
            };

            $locked->status = $target;
            $locked->save();

            return [$locked, $from];
        });

        AwardShowStatusChanged::dispatch($updated, $from, $target);

        return $updated;
    }

    /**
     * Ceremony: reveal the next unrevealed category (by sort_order) and broadcast it.
     */
    public function revealNext(AwardShow $show): AwardCategory
    {
        $category = DB::transaction(function () use ($show) {
            /** @var AwardShow $locked */
            $locked = AwardShow::query()->lockForUpdate()->findOrFail($show->id);

            if (! $locked->ceremony_enabled) {
                throw new AwardRuleException('Ceremony is not enabled for this show.');
            }
            if ($locked->status !== AwardShowStatusEnum::ANNOUNCED) {
                throw new AwardRuleException('Winners can only be revealed after the show is announced.');
            }

            /** @var AwardCategory|null $next */
            $next = $locked->categories()->whereNull('revealed_at')->first();
            if ($next === null) {
                throw new AwardRuleException('Every category has already been revealed.');
            }

            $next->revealed_at = now();
            $next->save();

            return $next;
        });

        // Best effort: the reveal is committed; apps that miss the event get it on refetch.
        try {
            AwardCategoryRevealed::dispatch($category->load('nominees'));
        } catch (Throwable $e) {
            report($e);
        }

        return $category;
    }

    private function toPublished(AwardShow $show): void
    {
        if (! $show->categories()->exists()) {
            throw new AwardRuleException('Add at least one category before publishing.');
        }
    }

    private function toVotingOpen(AwardShow $show): void
    {
        if (AwardVoteService::deviceSaltMissing()) {
            throw new AwardRuleException('Voting is not set up on the server yet: AWARDS_DEVICE_SALT is missing.');
        }

        $fanVote = $show->categories()
            ->where('decision_mode', AwardDecisionModeEnum::FAN_VOTE->value)
            ->withCount(['nominees as active_nominees_count' => fn ($q) => $q->whereNull('opted_out_at')])
            ->get();

        if ($fanVote->isEmpty()) {
            throw new AwardRuleException('Voting needs at least one fan vote category.');
        }

        $min = (int) config('awards.min_fan_vote_nominees', 2);
        foreach ($fanVote as $category) {
            if ($category->active_nominees_count < $min) {
                throw new AwardRuleException("\"{$category->title}\" needs at least {$min} nominees before voting opens.");
            }
        }

        if ($show->voting_closes_at && $show->voting_closes_at->lte(now())) {
            throw new AwardRuleException('The voting close time is in the past. Update the timeline first.');
        }

        if ($show->voting_opens_at === null) {
            $show->voting_opens_at = now();
        }

        $this->snapshotRoster($show);
    }

    private function toVotingClosed(AwardShow $show): void
    {
        if ($show->voting_closes_at === null || $show->voting_closes_at->isFuture()) {
            $show->voting_closes_at = now();
        }
    }

    /**
     * @param  array<int|string, list<int>>  $winners
     */
    private function toAnnounced(AwardShow $show, array $winners): void
    {
        if ($show->status === AwardShowStatusEnum::PUBLISHED && $show->hasFanVoteCategories()) {
            throw new AwardRuleException('This show has fan vote categories. Open and close voting before announcing.');
        }

        if (! $show->categories()->exists()) {
            throw new AwardRuleException('Add at least one category before announcing.');
        }

        // Curated-only shows never opened voting, so freeze the roster now.
        if ($show->status === AwardShowStatusEnum::PUBLISHED) {
            $this->snapshotRoster($show);
        }

        $this->tallies->freeze($show, $winners);
        $show->announced_at = now();
    }

    /** Freeze the roster: copy every nominee's current name and avatar onto the row. */
    private function snapshotRoster(AwardShow $show): void
    {
        AwardNominee::query()
            ->whereIn('category_id', $show->categories()->select('id'))
            ->with('user')
            ->each(function (AwardNominee $nominee) {
                $nominee->takeSnapshot();
                $nominee->save();
            });
    }

    private function toArchived(AwardShow $show): void
    {
        if (! $show->ceremony_enabled) {
            return;
        }

        // Reveal whatever the ceremony skipped, in order, so replay still works.
        $base = now();
        $show->categories()->whereNull('revealed_at')->get()->each(function (AwardCategory $category, int $i) use ($base) {
            $category->revealed_at = $base->copy()->addSeconds($i);
            $category->save();
        });
    }
}
