<?php

namespace App\Http\Controllers\Admin\Award;

use App\Enums\Award\AwardDecisionModeEnum;
use App\Http\Controllers\BaseControllerTrait;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\Award\AwardCategoryRequest;
use App\Http\Requests\Admin\Award\AwardNomineeRequest;
use App\Http\Requests\Admin\Award\AwardReorderRequest;
use App\Http\Requests\Admin\Award\AwardSponsorRequest;
use App\Http\Resources\Admin\Award\AwardShowResource;
use App\Models\AwardCategory;
use App\Models\AwardNominee;
use App\Models\AwardShow;
use App\Models\AwardSponsor;
use App\Services\Award\AwardEditPolicy;
use App\Services\Award\AwardRuleException;
use App\Support\Award\AwardCache;
use App\Support\Media\MediaDisk;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * Categories, nominees and sponsors of a show. Every write returns the full show detail.
 * Edit rules: docs/FAN_AWARDS_DESIGN.md §4 via AwardEditPolicy.
 */
class AwardShowContentController extends Controller
{
    use BaseControllerTrait;

    public function __construct(private readonly AwardEditPolicy $policy) {}

    // ── Categories ────────────────────────────────────────────────────────────

    public function storeCategory(AwardCategoryRequest $request, AwardShow $show): JsonResponse
    {
        $data = $request->validated();
        $this->policy->assertCanAddOrRemoveCategory($show, AwardDecisionModeEnum::from($data['decision_mode']));

        $category = $show->categories()->create([
            ...$data,
            'sort_order' => (int) $show->categories()->max('sort_order') + 1,
        ]);

        return $this->created($show, $category, 'Category added.');
    }

    public function updateCategory(AwardCategoryRequest $request, AwardCategory $category): JsonResponse
    {
        $data = $request->validated();
        $show = $category->show;

        if (array_key_exists('decision_mode', $data) && $data['decision_mode'] !== $category->decision_mode->value) {
            $this->policy->assertCanChangeDecisionMode($show);
        }

        $category->update($data);

        return $this->detail($show, 'Category updated.');
    }

    public function destroyCategory(AwardCategory $category): JsonResponse
    {
        $show = $category->show;
        $this->policy->assertCanAddOrRemoveCategory($show, $category->decision_mode);

        $paths = array_filter([$category->stage_artwork_path, ...$category->sponsors()->pluck('logo_path')->all()]);
        $category->delete();
        foreach ($paths as $path) {
            MediaDisk::delete($path);
        }

        return $this->detail($show, 'Category removed.');
    }

    public function reorderCategories(AwardReorderRequest $request, AwardShow $show): JsonResponse
    {
        $this->reorder($show->id, AwardCategory::query()->where('show_id', $show->id), $request->validated('ids'));

        return $this->detail($show, 'Categories reordered.');
    }

    // ── Nominees ──────────────────────────────────────────────────────────────

    public function storeNominee(AwardNomineeRequest $request, AwardCategory $category): JsonResponse
    {
        $show = $category->show;
        $this->policy->assertCanAddOrRemoveNominee($show, $category);

        try {
            // Savepoint so a duplicate never poisons an outer Postgres transaction.
            $nominee = DB::transaction(fn () => $category->nominees()->create([
                'user_id' => (int) $request->validated('user_id'),
                'sort_order' => (int) $category->nominees()->max('sort_order') + 1,
            ]));
        } catch (UniqueConstraintViolationException) {
            throw new AwardRuleException('This user is already nominated in this category.');
        }

        // Roster already frozen (curated nominee added while voting is open): snapshot now.
        if ($show->status->isRosterFrozen()) {
            $nominee->load('user');
            $nominee->takeSnapshot();
            $nominee->save();
        }

        return $this->detail($show, 'Nominee added.', 'CREATED');
    }

    public function updateNominee(AwardNomineeRequest $request, AwardNominee $nominee): JsonResponse
    {
        $show = $nominee->category->show;
        $this->policy->assertCanToggleOptOut($show);

        $nominee->opted_out_at = $request->boolean('opted_out') ? ($nominee->opted_out_at ?? now()) : null;
        $nominee->save();

        return $this->detail($show, $nominee->opted_out_at ? 'Nominee opted out.' : 'Nominee restored.');
    }

    public function destroyNominee(AwardNominee $nominee): JsonResponse
    {
        $category = $nominee->category;
        $show = $category->show;
        $this->policy->assertCanAddOrRemoveNominee($show, $category);

        $nominee->delete();

        return $this->detail($show, 'Nominee removed.');
    }

    public function reorderNominees(AwardReorderRequest $request, AwardCategory $category): JsonResponse
    {
        $this->reorder($category->show_id, AwardNominee::query()->where('category_id', $category->id), $request->validated('ids'));

        return $this->detail($category->show, 'Nominees reordered.');
    }

    // ── Sponsors ──────────────────────────────────────────────────────────────

    public function storeSponsor(AwardSponsorRequest $request, AwardShow $show): JsonResponse
    {
        $data = $request->validated();
        $this->assertCategoryInShow($show, $data['category_id'] ?? null);

        $sponsor = $show->sponsors()->create([
            ...$data,
            'sort_order' => (int) $show->sponsors()->max('sort_order') + 1,
        ]);

        return $this->created($show, $sponsor, 'Sponsor added.');
    }

    public function updateSponsor(AwardSponsorRequest $request, AwardSponsor $sponsor): JsonResponse
    {
        $data = $request->validated();
        $show = $sponsor->show;
        if (array_key_exists('category_id', $data)) {
            $this->assertCategoryInShow($show, $data['category_id']);
        }

        $sponsor->update($data);

        return $this->detail($show, 'Sponsor updated.');
    }

    public function destroySponsor(AwardSponsor $sponsor): JsonResponse
    {
        $show = $sponsor->show;
        $logo = $sponsor->logo_path;
        $sponsor->delete();
        MediaDisk::delete($logo);

        return $this->detail($show, 'Sponsor removed.');
    }

    public function reorderSponsors(AwardReorderRequest $request, AwardShow $show): JsonResponse
    {
        $this->reorder($show->id, AwardSponsor::query()->where('show_id', $show->id), $request->validated('ids'));

        return $this->detail($show, 'Sponsors reordered.');
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /**
     * @param  Builder<Model>  $scope
     * @param  list<int>  $ids  the complete set of ids in the new order
     */
    private function reorder(int $showId, $scope, array $ids): void
    {
        $existing = (clone $scope)->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $given = collect($ids)->map(fn ($id) => (int) $id)->sort()->values()->all();

        if ($existing !== $given) {
            throw new AwardRuleException('The order must list every item exactly once. Refresh and try again.');
        }

        DB::transaction(function () use ($showId, $scope, $ids) {
            foreach (array_values($ids) as $index => $id) {
                (clone $scope)->whereKey((int) $id)->update(['sort_order' => $index + 1]);
            }
            // Query-builder updates fire no model events.
            AwardCache::invalidate($showId);
        });
    }

    private function assertCategoryInShow(AwardShow $show, mixed $categoryId): void
    {
        if ($categoryId === null) {
            return;
        }

        if (! $show->categories()->whereKey((int) $categoryId)->exists()) {
            throw new AwardRuleException('That category is not part of this show.');
        }
    }

    /** The detail plus the new row's id, so the backoffice uploads its image to the right one. */
    private function created(AwardShow $show, Model $row, string $message): JsonResponse
    {
        return $this->success([
            ...AwardShowResource::detail($show)->resolve(),
            'created_id' => $row->getKey(),
        ], $message, 'CREATED');
    }

    private function detail(AwardShow $show, string $message, string $type = 'SUCCESS'): JsonResponse
    {
        return $this->success(AwardShowResource::detail($show), $message, $type);
    }
}
