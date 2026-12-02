<?php

namespace App\Services\User;

use App\Models\User;
use App\Models\UserFollow;
use App\Services\Safety\UserBlockService;
use Illuminate\Support\Collection;

/**
 * Cursor-paginated followers / following directories for profile hubs.
 */
class UserFollowListService
{
    public const DEFAULT_PER_PAGE = 20;

    public const MAX_PER_PAGE = 50;

    public function __construct(
        private readonly UserBlockService $blocks,
    ) {}

    /**
     * People who follow `$subject` (newest follow edges first).
     *
     * @return array{
     *   users: Collection<int, User>,
     *   next_cursor: ?string,
     *   prev_cursor: ?string,
     *   has_more: bool,
     *   per_page: int
     * }
     */
    public function followers(User $viewer, User $subject, int $perPage): array
    {
        return $this->page(
            viewer: $viewer,
            subjectId: (int) $subject->id,
            subjectColumn: 'followed_user_id',
            listedColumn: 'follower_id',
            perPage: $perPage,
        );
    }

    /**
     * People `$subject` follows (newest follow edges first).
     *
     * @return array{
     *   users: Collection<int, User>,
     *   next_cursor: ?string,
     *   prev_cursor: ?string,
     *   has_more: bool,
     *   per_page: int
     * }
     */
    public function following(User $viewer, User $subject, int $perPage): array
    {
        return $this->page(
            viewer: $viewer,
            subjectId: (int) $subject->id,
            subjectColumn: 'follower_id',
            listedColumn: 'followed_user_id',
            perPage: $perPage,
        );
    }

    public function clampPerPage(int $perPage): int
    {
        if ($perPage < 1) {
            return self::DEFAULT_PER_PAGE;
        }

        return min(self::MAX_PER_PAGE, $perPage);
    }

    /**
     * Cursor stays on `user_follows.id` — never swap the paginator collection for users
     * (that would re-encode the next cursor from user ids).
     *
     * @return array{
     *   users: Collection<int, User>,
     *   next_cursor: ?string,
     *   prev_cursor: ?string,
     *   has_more: bool,
     *   per_page: int
     * }
     */
    private function page(
        User $viewer,
        int $subjectId,
        string $subjectColumn,
        string $listedColumn,
        int $perPage,
    ): array {
        $perPage = $this->clampPerPage($perPage);
        $blockedIds = $this->blocks->blockedUserIdsFor((int) $viewer->id);

        $edgePage = UserFollow::query()
            ->where($subjectColumn, $subjectId)
            ->when($blockedIds !== [], fn ($q) => $q->whereNotIn($listedColumn, $blockedIds))
            ->orderByDesc('id')
            ->cursorPaginate($perPage);

        /** @var Collection<int, UserFollow> $edges */
        $edges = collect($edgePage->items());
        $listedIds = $edges->pluck($listedColumn)->map(fn ($id) => (int) $id)->all();

        $users = User::query()
            ->appUsers()
            ->active()
            ->whereIn('id', $listedIds)
            ->get([
                'id',
                'name',
                'nickname',
                'avatar',
                'is_official',
                'followers_count',
                'playing_role',
            ])
            ->keyBy('id');

        $viewerFollowing = $listedIds === []
            ? collect()
            : UserFollow::query()
                ->where('follower_id', $viewer->id)
                ->whereIn('followed_user_id', $listedIds)
                ->pluck('followed_user_id')
                ->map(fn ($id) => (int) $id)
                ->flip();

        $ordered = $edges
            ->map(function (UserFollow $edge) use ($listedColumn, $users, $viewerFollowing, $viewer) {
                $id = (int) $edge->{$listedColumn};
                $user = $users->get($id);
                if ($user === null) {
                    return null;
                }
                $user->setAttribute(
                    'viewer_is_following',
                    $id === (int) $viewer->id ? false : $viewerFollowing->has($id),
                );

                return $user;
            })
            ->filter()
            ->values();

        return [
            'users' => $ordered,
            'next_cursor' => $edgePage->nextCursor()?->encode(),
            'prev_cursor' => $edgePage->previousCursor()?->encode(),
            'has_more' => $edgePage->hasMorePages(),
            'per_page' => $edgePage->perPage(),
        ];
    }
}
