<?php

namespace App\Events\Broadcast\Award;

use App\Models\AwardCategory;
use App\Models\AwardNominee;
use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * Ceremony reveal on public channel `awards.show.{showId}` (docs/FAN_AWARDS_DESIGN.md §6).
 * Apps that miss it still get winners on refetch.
 */
class AwardCategoryRevealed implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets;

    public function __construct(public readonly AwardCategory $category) {}

    /**
     * @return array<int, Channel>
     */
    public function broadcastOn(): array
    {
        return [new Channel('awards.show.'.$this->category->show_id)];
    }

    public function broadcastAs(): string
    {
        return 'award.category.revealed';
    }

    /**
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        $winners = $this->category->nominees
            ->filter(fn (AwardNominee $n) => $n->is_winner)
            ->map(fn (AwardNominee $n) => [
                'nominee_id' => $n->id,
                'user_id' => $n->user_id,
                'display_name' => $n->resolvedDisplayName(),
                'avatar_url' => $n->resolvedAvatarUrl(),
                'vote_count' => $n->vote_count,
            ])
            ->values()
            ->all();

        return [
            'show_id' => $this->category->show_id,
            'category_id' => $this->category->id,
            'revealed_at' => $this->category->revealed_at?->toIso8601String(),
            'winners' => $winners,
        ];
    }
}
