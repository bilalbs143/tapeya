<?php

namespace App\Http\Resources\Admin;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class StreamAdminResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'match_id' => $this->match_id,
            'owner_user_id' => $this->owner_user_id,
            'title' => $this->title,
            'description' => $this->description,
            'streaming_url' => $this->streaming_url,
            'provider' => $this->provider,
            'status' => $this->status,
            'ads_allowed' => (bool) ($this->ads_allowed ?? true),
            'provider_stream_id' => $this->provider_stream_id,
            'provider_playback_id' => $this->provider_playback_id,
            'youtube_stream_key_id' => $this->youtube_stream_key_id,
            'embed_url' => $this->embed_url,
            'started_at' => $this->started_at?->toIso8601String(),
            'ended_at' => $this->ended_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
