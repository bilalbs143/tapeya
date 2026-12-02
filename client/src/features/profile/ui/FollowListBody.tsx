import { Link } from 'react-router-dom';

import { APP_PATHS } from '@/shared/config/paths';
import { PageDock, ScreenBar } from '@/shared/layout';
import { Button } from '@/shared/ui/Button';
import { Spinner } from '@/shared/ui/Spinner';
import { EmptyState, ErrorState, SKELETON, UserRowSkeleton } from '@/shared/ui/states';

import { FollowConnectionRow } from './FollowConnectionRow';
import type { useFollowList } from './useFollowList';

type FollowListFlow = ReturnType<typeof useFollowList>;

type FollowListBodyProps = {
  flow: FollowListFlow;
};

/** Infinite followers / following directory — no Discover search bar. */
export function FollowListBody({ flow }: FollowListBodyProps) {
  const {
    title,
    subtitle,
    emptyTitle,
    emptyDescription,
    isOwn,
    users,
    invalid,
    resolving,
    isLoading,
    isError,
    refetch,
    canLoadMore,
    loadingMore,
    loadMoreRef,
    goBack,
    goDiscover,
  } = flow;

  return (
    <PageDock header={<ScreenBar title={title} subtitle={subtitle} onBack={goBack} />}>
      {invalid ? (
        <ErrorState page title="Couldn't Open This List" description="That profile link looks off." onRetry={goBack} />
      ) : null}

      {!invalid && (resolving || isLoading) ? (
        <ul className="flex flex-col pb-6" aria-busy="true" aria-label={`Loading ${title}`}>
          {Array.from({ length: SKELETON.userRows }, (_, i) => (
            <li key={i} className="border-border-subtle border-b px-4 py-3.5">
              <UserRowSkeleton />
            </li>
          ))}
        </ul>
      ) : null}

      {!invalid && isError ? (
        <ErrorState
          page
          title={`Couldn't Load ${title}`}
          description="Check your connection and try again."
          onRetry={() => void refetch()}
        />
      ) : null}

      {!invalid && !resolving && !isLoading && !isError && users.length === 0 ? (
        <EmptyState
          size="lg"
          title={emptyTitle}
          description={emptyDescription}
          action={
            isOwn ? (
              <Button size="sm" onClick={goDiscover}>
                Find Players
              </Button>
            ) : (
              <Button size="sm" variant="secondary" asChild>
                <Link to={APP_PATHS.discover}>Discover Players</Link>
              </Button>
            )
          }
        />
      ) : null}

      {!invalid && !resolving && !isLoading && !isError && users.length > 0 ? (
        <ul className="flex flex-col pb-8">
          {users.map((user) => (
            <FollowConnectionRow key={user.id} user={user} className="border-border-subtle border-b px-4 py-3.5" />
          ))}
          {canLoadMore ? (
            <li ref={loadMoreRef} className="flex h-12 items-center justify-center" aria-hidden={!loadingMore}>
              {loadingMore ? <Spinner size="sm" /> : null}
            </li>
          ) : null}
        </ul>
      ) : null}
    </PageDock>
  );
}
