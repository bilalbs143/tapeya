<?php

namespace App\Http\Resources\User;

use App\Support\Media\MediaDisk;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TeamResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $team = $this->resource;

        return [
            'id' => $team->id,
            'name' => $team->name,
            'logo' => MediaDisk::url($team->logo),
            'code' => $team->code,
            'country' => $team->country,
            'city' => $team->city,

            'sponsor' => $team->sponsor,
            'icon_players' => $team->icon_players,
            'is_ad_hoc' => (bool) $team->is_ad_hoc,

            'owner_id' => $team->user_id,
            'owner' => $this->whenLoaded('owner', fn () => new UserResource($team->owner)),

            'created_by' => $team->created_by,
            'creator' => $this->whenLoaded('creator', fn () => new UserResource($team->creator)),

            'group_index' => $this->when(isset($team->pivot), fn () => $team->pivot->group_index),
            /** Tournament team lists: true once the team saved a squad for this tournament (else club roster). */
            'own_squad' => $this->when(isset($team->pivot->has_own_squad), fn () => (bool) $team->pivot->has_own_squad),
            'squad_count' => $this->when(isset($team->squad_count), fn () => (int) $team->squad_count),

            'created_at' => $team->created_at?->toIso8601String(),
            'updated_at' => $team->updated_at?->toIso8601String(),
        ];
    }
}
