<?php

namespace App\Services\Award;

use App\Enums\Award\AwardSectionTypeEnum;
use App\Models\AwardCategory;
use App\Models\AwardNominee;
use App\Models\AwardShow;
use App\Models\AwardSponsor;
use App\Support\Media\MediaDisk;

/**
 * Public app documents (docs/FAN_AWARDS_DESIGN.md §5). Identical for every viewer so it can be
 * cached; per-user state is added by AwardController (hub ballots, GET awards/{slug}/me).
 */
final class AwardShowPresenter
{
    /**
     * Expects `categories` loaded with `active_nominees_count`.
     *
     * @return array<string, mixed>
     */
    public function hubCard(AwardShow $show): array
    {
        return [
            'slug' => $show->slug,
            'name' => $show->name,
            'cover_url' => MediaDisk::url($show->cover_path),
            'status' => $show->status->value,
            'voting_open' => $show->isVotingWindowOpen(),
            'results_visible' => $show->resultsVisible(),
            'theme' => $this->theme($show),
            'timeline' => $this->timeline($show),
            'categories_count' => $show->categories->count(),
            'nominees_count' => (int) $show->categories->sum('active_nominees_count'),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function document(AwardShow $show): array
    {
        $show->loadMissing(['categories.nominees.user', 'categories.sponsors', 'sponsors']);

        return [
            'show' => [
                'id' => $show->id,
                'slug' => $show->slug,
                'name' => $show->name,
                'description' => $show->description,
                'cover_url' => MediaDisk::url($show->cover_path),
                'stage_artwork_url' => MediaDisk::url($show->stage_artwork_path),
                'status' => $show->status->value,
                'theme' => $this->theme($show),
                'timeline' => $this->timeline($show),
                'voting_open' => $show->isVotingWindowOpen(),
                'results_visible' => $show->resultsVisible(),
                'realtime_channel' => $show->ceremony_enabled ? 'awards.show.'.$show->id : null,
            ],
            'sections' => $this->sections($show),
            'categories' => $show->categories
                ->map(fn (AwardCategory $c) => $this->category($show, $c))
                ->values()
                ->all(),
            'sponsors' => $show->sponsors
                ->filter(fn (AwardSponsor $s) => $s->category_id === null)
                ->map(fn (AwardSponsor $s) => $this->sponsor($s))
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function category(AwardShow $show, AwardCategory $category): array
    {
        $visible = $show->categoryResultsVisible($category);

        return [
            'id' => $category->id,
            'title' => $category->title,
            'description' => $category->description,
            // The category's own artwork only; null means "use the show's".
            'stage_artwork_url' => MediaDisk::url($category->stage_artwork_path),
            'icon' => $category->icon?->value,
            'icon_svg' => $category->icon_svg,
            'color' => $category->color,
            'decision_mode' => $category->decision_mode->value,
            'revealed' => $visible,
            'nominees' => $category->nominees
                ->reject(fn (AwardNominee $n) => $n->isOptedOut())
                ->map(fn (AwardNominee $n) => [
                    'id' => $n->id,
                    'display_name' => $n->resolvedDisplayName(),
                    'avatar_url' => $n->resolvedAvatarUrl(),
                    ...$this->profile($n),
                    'vote_count' => $visible ? $n->vote_count : null,
                    'rank' => $visible ? $n->rank : null,
                    'is_winner' => $visible ? (bool) $n->is_winner : null,
                ])
                ->values()
                ->all(),
            'sponsors' => $category->sponsors->map(fn (AwardSponsor $s) => $this->sponsor($s))->values()->all(),
        ];
    }

    /**
     * Player details for the ballot card. Only fields already on the public profile
     * (PublicUserProfileResource); a deleted account shares nothing.
     *
     * @return array{playing_role: ?string, city: ?string}
     */
    private function profile(AwardNominee $nominee): array
    {
        $user = $nominee->user?->trashed() ? null : $nominee->user;

        return [
            'playing_role' => $user?->playing_role?->label(),
            'city' => trim((string) $user?->city) ?: null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function sponsor(AwardSponsor $sponsor): array
    {
        return [
            'id' => $sponsor->id,
            'name' => $sponsor->name,
            'logo_url' => MediaDisk::url($sponsor->logo_path),
            'url' => $sponsor->url,
        ];
    }

    /**
     * @return list<array{id: string, type: string, props: object}>
     */
    private function sections(AwardShow $show): array
    {
        $sections = $show->sections ?? AwardSectionTypeEnum::defaultSections();

        return array_values(array_map(fn (array $s) => [
            'id' => (string) $s['id'],
            'type' => (string) $s['type'],
            // Always an object in JSON, even when empty.
            'props' => (object) ($s['props'] ?? []),
        ], array_filter($sections, 'is_array')));
    }

    private function theme(AwardShow $show): object
    {
        return (object) ($show->theme ?? []);
    }

    /**
     * @return array<string, ?string>
     */
    private function timeline(AwardShow $show): array
    {
        return [
            'voting_opens_at' => $show->voting_opens_at?->toIso8601String(),
            'voting_closes_at' => $show->voting_closes_at?->toIso8601String(),
            'announced_at' => $show->announced_at?->toIso8601String(),
        ];
    }
}
