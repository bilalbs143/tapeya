<?php

namespace App\Enums\Award;

use App\Enums\BaseEnumTrait;

enum AwardShowStatusEnum: string
{
    use BaseEnumTrait;

    case DRAFT = 'draft';
    case PUBLISHED = 'published';
    case VOTING_OPEN = 'voting_open';
    case VOTING_CLOSED = 'voting_closed';
    case ANNOUNCED = 'announced';
    case ARCHIVED = 'archived';

    public function label(): string
    {
        return match ($this) {
            self::DRAFT => 'Draft',
            self::PUBLISHED => 'Published',
            self::VOTING_OPEN => 'Voting Open',
            self::VOTING_CLOSED => 'Voting Closed',
            self::ANNOUNCED => 'Announced',
            self::ARCHIVED => 'Archived',
        };
    }

    /** Visible on the public hub / show page. */
    public function isPublic(): bool
    {
        return $this !== self::DRAFT;
    }

    /** Results (tallies, winners) are frozen and may be shown. */
    public function hasResults(): bool
    {
        return $this === self::ANNOUNCED || $this === self::ARCHIVED;
    }

    /** Roster frozen: voting has opened at least once. */
    public function isRosterFrozen(): bool
    {
        return in_array($this, [self::VOTING_OPEN, self::VOTING_CLOSED, self::ANNOUNCED, self::ARCHIVED], true);
    }

    /**
     * Statuses reachable from this one (design §2). Rule checks live in AwardShowStateMachine.
     *
     * @return list<self>
     */
    public function nextStatuses(): array
    {
        return match ($this) {
            self::DRAFT => [self::PUBLISHED],
            self::PUBLISHED => [self::VOTING_OPEN, self::ANNOUNCED],
            self::VOTING_OPEN => [self::VOTING_CLOSED],
            self::VOTING_CLOSED => [self::ANNOUNCED],
            self::ANNOUNCED => [self::ARCHIVED],
            self::ARCHIVED => [],
        };
    }
}
