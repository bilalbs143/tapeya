<?php

namespace App\Http\Controllers\User;

use App\Enums\Award\AwardShowStatusEnum;
use App\Http\ApiErrorCatalog;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Models\AwardCategory;
use App\Models\AwardShow;
use App\Services\Award\AwardShowPresenter;
use App\Services\Award\AwardVoteRejected;
use App\Services\Award\AwardVoteService;
use App\Support\Award\AwardCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Fan Awards for the app (docs/FAN_AWARDS_DESIGN.md §5, §8).
 */
class AwardController extends Controller
{
    use BaseControllerTrait;

    public function __construct(
        private readonly AwardShowPresenter $presenter,
        private readonly AwardVoteService $votes,
    ) {}

    /** Hub: current shows by hub_priority, past (archived) shows below. Cached; the viewer's ballots are added per request. */
    public function index(Request $request): JsonResponse
    {
        $hub = AwardCache::hub(function () {
            [$past, $current] = AwardShow::query()->publicVisible()
                ->with(['categories' => fn ($q) => $q->withCount([
                    'nominees as active_nominees_count' => fn ($n) => $n->whereNull('opted_out_at'),
                ])])
                ->orderByDesc('hub_priority')
                ->orderByDesc('id')
                ->limit(100)
                ->get()
                ->partition(fn (AwardShow $s) => $s->status === AwardShowStatusEnum::ARCHIVED);

            return [
                'current' => $current->map(fn (AwardShow $s) => $this->presenter->hubCard($s))->values()->all(),
                'past' => $past
                    ->sortByDesc(fn (AwardShow $s) => $s->announced_at?->getTimestamp() ?? 0)
                    ->map(fn (AwardShow $s) => $this->presenter->hubCard($s))
                    ->values()
                    ->all(),
            ];
        });

        $openSlugs = array_column(array_filter($hub['current'], fn (array $card) => $card['voting_open']), 'slug');
        $ballots = $this->votes->ballotProgress($openSlugs, $request->user());
        $hub['current'] = array_map(
            fn (array $card) => [...$card, 'ballot' => $ballots[$card['slug']] ?? null],
            $hub['current'],
        );

        return $this->success($hub);
    }

    /** Same for every viewer, so it is cached (AwardCache); per-viewer state is in me(). */
    public function show(string $slug): JsonResponse
    {
        $show = $this->findShow($slug);

        $document = AwardCache::document($show->id, fn () => $this->presenter->document($show));
        // Time-based, so never from the cache: apps refetch the moment voting opens or closes.
        $document['show']['voting_open'] = $show->isVotingWindowOpen();

        return $this->success($document);
    }

    /** Per-viewer state, kept out of the shared document. */
    public function me(Request $request, string $slug): JsonResponse
    {
        $show = $this->findShow($slug);
        $user = $request->user();
        $reason = $this->votes->ineligibilityReason($show, $user, $request->header('X-Platform'));

        return $this->success([
            'can_vote' => $reason === null,
            'reason' => $reason,
            'reason_message' => $reason ? $this->votes->messageFor($reason) : null,
            'votes' => (object) $this->votes->votesByCategory($show, $user),
        ]);
    }

    public function vote(Request $request, string $slug, int $categoryId): JsonResponse
    {
        $data = $request->validate([
            'nominee_id' => ['required', 'integer'],
        ]);

        $show = $this->findShow($slug);
        $category = AwardCategory::query()->where('show_id', $show->id)->find($categoryId);
        if ($category === null) {
            return $this->notFound('Category not found.');
        }

        try {
            $vote = $this->votes->cast(
                $show,
                $category,
                (int) $data['nominee_id'],
                $request->user(),
                $request->header('X-Platform'),
                $request->header('X-Device-Id'),
            );
        } catch (AwardVoteRejected $e) {
            return response()->json(array_filter([
                'message' => $e->getMessage(),
                'type' => $e->type,
                'reason' => $e->reason,
                'data' => $e->existingVote ? [
                    'category_id' => $e->existingVote->category_id,
                    'nominee_id' => $e->existingVote->nominee_id,
                ] : null,
            ], fn ($v) => $v !== null), ApiErrorCatalog::statusForType($e->type));
        }

        return $this->success([
            'category_id' => $vote->category_id,
            'nominee_id' => $vote->nominee_id,
        ], 'Vote recorded.', 'CREATED');
    }

    private function findShow(string $slug): AwardShow
    {
        return AwardShow::query()->publicVisible()->where('slug', $slug)->firstOrFail();
    }
}
