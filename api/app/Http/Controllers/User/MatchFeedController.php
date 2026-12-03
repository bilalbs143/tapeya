<?php

namespace App\Http\Controllers\User;

use App\Enums\Event\MatchKindEnum;
use App\Enums\Event\MatchStatusEnum;
use App\Enums\Tournament\TournamentTypeEnum;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Http\Resources\User\TournamentMatchResource;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public scorecard feed — fixtures from open tournaments, live first, then upcoming, then results.
 * Replaces loading every tournament with all its matches (`/tournaments?all=1&with_matches=1`).
 *
 * GET /matches/feed?tournament_id=&page=&per_page=
 * → { items: TournamentMatchResource[], tournaments: [{id, name}], next_page: int|null }
 */
class MatchFeedController extends Controller
{
    use BaseControllerTrait;

    private const PER_PAGE = 20;

    private const MAX_PER_PAGE = 50;

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'tournament_id' => ['nullable', 'integer'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:'.self::MAX_PER_PAGE],
        ]);
        $page = (int) ($validated['page'] ?? 1);
        $perPage = (int) ($validated['per_page'] ?? self::PER_PAGE);

        $base = fn (): Builder => TournamentMatch::query()
            ->where('kind', MatchKindEnum::TOURNAMENT->value)
            ->where('status', '!=', MatchStatusEnum::CANCELLED->value)
            ->whereHas('tournament', fn ($t) => $t->where('tournament_type', TournamentTypeEnum::OPEN_TOURNAMENT->value));

        $live = [MatchStatusEnum::TOSS_DONE->value, MatchStatusEnum::IN_PROGRESS->value];
        $scheduled = MatchStatusEnum::SCHEDULED->value;
        $query = $base()
            ->when(isset($validated['tournament_id']), fn ($q) => $q->where('tournament_id', $validated['tournament_id']))
            ->with(['homeTeam', 'awayTeam', 'winningTeam', 'stream', 'tournament'])
            ->orderByRaw(
                'CASE WHEN status IN (?, ?) THEN 0 WHEN status = ? THEN 1 ELSE 2 END',
                [...$live, $scheduled],
            )
            // Upcoming: soonest first (undated last). Live and results: latest first.
            ->orderByRaw('CASE WHEN status = ? AND match_date IS NULL THEN 1 ELSE 0 END', [$scheduled])
            ->orderByRaw('CASE WHEN status = ? THEN match_date END ASC', [$scheduled])
            ->orderByRaw("CASE WHEN status = ? THEN COALESCE(match_time, '00:00:00') END ASC", [$scheduled])
            ->orderByDesc('match_date')
            ->orderByRaw("COALESCE(match_time, '00:00:00') DESC")
            ->orderByDesc('id');

        // One extra row tells us whether another page exists without a COUNT(*).
        $rows = $query->forPage($page, $perPage)->limit($perPage + 1)->get();
        $hasMore = $rows->count() > $perPage;
        $items = $rows->take($perPage)->values();

        $tournaments = Tournament::query()
            ->whereIn('id', $base()->select('tournament_id'))
            ->orderBy('tournament_name')
            ->get(['id', 'tournament_name'])
            ->map(fn (Tournament $t) => ['id' => (int) $t->id, 'name' => (string) $t->tournament_name])
            ->values();

        return $this->success([
            'items' => TournamentMatchResource::collection($items),
            'tournaments' => $tournaments,
            'next_page' => $hasMore ? $page + 1 : null,
        ]);
    }
}
