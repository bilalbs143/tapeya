<?php

namespace App\Services\Award;

use App\Enums\Award\AwardDecisionModeEnum;
use App\Enums\Award\AwardShowStatusEnum;
use App\Models\AwardCategory;
use App\Models\AwardShow;

/**
 * Edit rules by show status (docs/FAN_AWARDS_DESIGN.md §4). Every admin write goes through here.
 *
 * | What                                   | draft/published | voting_open   | voting_closed | announced+ |
 * | Copy, cover, theme, sections, sponsors | yes             | yes           | yes           | yes        |
 * | Add / remove category                  | yes             | curated only  | no            | no         |
 * | Reorder categories / nominees          | yes             | yes           | yes           | yes        |
 * | Add / remove nominees                  | yes             | curated only  | no            | no         |
 * | Change decision mode                   | yes             | no            | no            | no         |
 */
final class AwardEditPolicy
{
    public function canAddOrRemoveCategory(AwardShow $show, AwardDecisionModeEnum $mode): bool
    {
        return match ($show->status) {
            AwardShowStatusEnum::DRAFT, AwardShowStatusEnum::PUBLISHED => true,
            AwardShowStatusEnum::VOTING_OPEN => $mode === AwardDecisionModeEnum::CURATED,
            default => false,
        };
    }

    public function canAddOrRemoveNominee(AwardShow $show, AwardCategory $category): bool
    {
        return $this->canAddOrRemoveCategory($show, $category->decision_mode);
    }

    public function canChangeDecisionMode(AwardShow $show): bool
    {
        return in_array($show->status, [AwardShowStatusEnum::DRAFT, AwardShowStatusEnum::PUBLISHED], true);
    }

    /** Opt-out is meaningful until results are frozen. */
    public function canToggleOptOut(AwardShow $show): bool
    {
        return ! $show->status->hasResults();
    }

    /** Only shows nobody has voted in can be deleted. */
    public function canDelete(AwardShow $show): bool
    {
        return in_array($show->status, [AwardShowStatusEnum::DRAFT, AwardShowStatusEnum::PUBLISHED], true);
    }

    public function assertCanAddOrRemoveCategory(AwardShow $show, AwardDecisionModeEnum $mode): void
    {
        if (! $this->canAddOrRemoveCategory($show, $mode)) {
            throw new AwardRuleException($show->status === AwardShowStatusEnum::VOTING_OPEN
                ? 'While voting is open only Panel Pick categories can be added or removed.'
                : 'Categories can no longer be added or removed for this show.');
        }
    }

    public function assertCanAddOrRemoveNominee(AwardShow $show, AwardCategory $category): void
    {
        if (! $this->canAddOrRemoveNominee($show, $category)) {
            throw new AwardRuleException($show->status === AwardShowStatusEnum::VOTING_OPEN
                ? 'While voting is open nominees can only change in Panel Pick categories. Use opt-out instead.'
                : 'Nominees can no longer be added or removed for this show.');
        }
    }

    public function assertCanChangeDecisionMode(AwardShow $show): void
    {
        if (! $this->canChangeDecisionMode($show)) {
            throw new AwardRuleException('The decision mode cannot change once voting has opened.');
        }
    }

    public function assertCanToggleOptOut(AwardShow $show): void
    {
        if (! $this->canToggleOptOut($show)) {
            throw new AwardRuleException('Results are frozen; nominees can no longer opt out.');
        }
    }

    public function assertCanDelete(AwardShow $show): void
    {
        if (! $this->canDelete($show)) {
            throw new AwardRuleException('Only draft or published shows can be deleted. Archive it instead.');
        }
    }

    /**
     * Flags for the backoffice so it can hide actions the API would refuse.
     *
     * @return array<string, bool>
     */
    public function flags(AwardShow $show): array
    {
        return [
            'can_edit_content' => true,
            'can_reorder' => true,
            'can_add_fan_vote_category' => $this->canAddOrRemoveCategory($show, AwardDecisionModeEnum::FAN_VOTE),
            'can_add_curated_category' => $this->canAddOrRemoveCategory($show, AwardDecisionModeEnum::CURATED),
            'can_change_decision_mode' => $this->canChangeDecisionMode($show),
            'can_toggle_opt_out' => $this->canToggleOptOut($show),
            'can_delete' => $this->canDelete($show),
        ];
    }
}
