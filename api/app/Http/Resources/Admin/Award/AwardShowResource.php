<?php

namespace App\Http\Resources\Admin\Award;

use App\Enums\Award\AwardSectionTypeEnum;
use App\Models\AwardCategory;
use App\Models\AwardNominee;
use App\Models\AwardShow;
use App\Models\AwardSponsor;
use App\Services\Award\AwardEditPolicy;
use App\Services\Award\AwardShowStateMachine;
use App\Support\Media\MediaDisk;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Backoffice view of a show. List rows carry counts; the detail adds categories, nominees,
 * sponsors, allowed transitions and edit-rule flags.
 *
 * @mixin AwardShow
 */
class AwardShowResource extends JsonResource
{
    /** Full detail, returned after every admin write so the backoffice can replace its state. */
    public static function detail(AwardShow $show): self
    {
        return new self(AwardShow::query()
            ->with(['categories.nominees.user', 'sponsors'])
            ->withCount('categories')
            ->findOrFail($show->id));
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var AwardShow $show */
        $show = $this->resource;
        $detailed = $show->relationLoaded('categories');

        return [
            'id' => $show->id,
            'name' => $show->name,
            'slug' => $show->slug,
            'description' => $show->description,
            'cover_url' => MediaDisk::url($show->cover_path),
            'stage_artwork_url' => MediaDisk::url($show->stage_artwork_path),
            'theme' => (object) ($show->theme ?? []),
            'status' => $show->status->value,
            'status_label' => $show->status->label(),
            'voting_opens_at' => $show->voting_opens_at?->toIso8601String(),
            'voting_closes_at' => $show->voting_closes_at?->toIso8601String(),
            'announced_at' => $show->announced_at?->toIso8601String(),
            'sections' => array_values(array_map(fn (array $s) => [
                'id' => (string) ($s['id'] ?? ''),
                'type' => (string) ($s['type'] ?? ''),
                // Always a JSON object, never [].
                'props' => (object) ($s['props'] ?? []),
            ], array_filter($show->sections ?? AwardSectionTypeEnum::defaultSections(), 'is_array'))),
            'ceremony_enabled' => (bool) $show->ceremony_enabled,
            'hub_priority' => (int) $show->hub_priority,
            'categories_count' => $this->when(isset($show->categories_count), fn () => (int) $show->categories_count),
            'categories' => $this->when($detailed, fn () => $show->categories->map(fn (AwardCategory $c) => [
                'id' => $c->id,
                'title' => $c->title,
                'description' => $c->description,
                'stage_artwork_url' => MediaDisk::url($c->stage_artwork_path),
                'icon' => $c->icon?->value,
                'icon_svg' => $c->icon_svg,
                'color' => $c->color,
                'decision_mode' => $c->decision_mode->value,
                'sort_order' => $c->sort_order,
                'revealed_at' => $c->revealed_at?->toIso8601String(),
                'nominees' => $c->nominees->map(fn (AwardNominee $n) => [
                    'id' => $n->id,
                    'user_id' => $n->user_id,
                    'display_name' => $n->resolvedDisplayName(),
                    'avatar_url' => $n->resolvedAvatarUrl(),
                    'nickname' => $n->user?->nickname,
                    'user_deleted' => $n->user === null || $n->user->trashed(),
                    'sort_order' => $n->sort_order,
                    'opted_out_at' => $n->opted_out_at?->toIso8601String(),
                    'vote_count' => $n->vote_count,
                    'rank' => $n->rank,
                    'is_winner' => (bool) $n->is_winner,
                ])->values(),
            ])->values()),
            'sponsors' => $this->when($show->relationLoaded('sponsors'), fn () => $show->sponsors->map(fn (AwardSponsor $s) => [
                'id' => $s->id,
                'category_id' => $s->category_id,
                'name' => $s->name,
                'logo_url' => MediaDisk::url($s->logo_path),
                'url' => $s->url,
                'sort_order' => $s->sort_order,
            ])->values()),
            'available_transitions' => $this->when($detailed, fn () => app(AwardShowStateMachine::class)->availableTransitions($show)),
            'rules' => $this->when($detailed, fn () => app(AwardEditPolicy::class)->flags($show)),
            'created_at' => $show->created_at?->toIso8601String(),
            'updated_at' => $show->updated_at?->toIso8601String(),
        ];
    }
}
