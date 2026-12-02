<?php

namespace App\Http\Controllers\User;

use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Http\Resources\User\QuickMatchResource;
use App\Models\TournamentMatch;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Unified scorer hub for My Matches: owned quick matches + staffed tournament fixtures.
 * Wire shape matches {@see QuickMatchResource} so the client list mapper stays shared.
 */
class MyMatchController extends Controller
{
    use BaseControllerTrait;

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $query = TournamentMatch::query()
            ->operableByAppUser($user)
            ->with(['homeTeam', 'awayTeam', 'createdBy', 'tossWinnerTeam', 'tournament'])
            ->orderByDesc('match_date')
            ->orderByDesc('id');

        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }

        return $this->success(QuickMatchResource::collection($this->paginateOrAll($query)));
    }
}
