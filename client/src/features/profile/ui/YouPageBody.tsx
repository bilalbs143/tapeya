import { PostCard } from '@/features/feed';

import { APP_PATHS } from '@/shared/config/paths';
import { PageDock } from '@/shared/layout';
import { EmptyState, ErrorState, PostSkeleton, ReelGridSkeleton, SKELETON } from '@/shared/ui/states';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/Tabs';

import { YOU_PROFILE_TABS } from '../lib/youPage';
import { ProfileHeader } from './ProfileHeader';
import { ReelGrid } from './ReelGrid';
import type { useYouPage } from './useYouPage';

type YouFlow = ReturnType<typeof useYouPage>;

type YouPageBodyProps = {
  flow: YouFlow;
};

/** Own header + Reels · Posts · Saved shelves. */
export function YouPageBody({ flow }: YouPageBodyProps) {
  const reelCount = SKELETON.reelGrid;
  const postCount = SKELETON.posts;
  const {
    me,
    tab,
    selectTab,
    reels,
    reelsLoading,
    reelsError,
    refetchReels,
    canLoadMoreReels,
    loadingMoreReels,
    loadMoreReelsRef,
    posts,
    postsLoading,
    postsError,
    refetchPosts,
    saved,
    savedLoading,
    savedError,
    refetchSaved,
    handleShare,
    goEdit,
    goCreateReel,
    goFollowers,
    goFollowing,
  } = flow;

  if (!me) return null;

  // PageDock must sit under a full-height ancestor so `h-full` resolves when the shell is fixed-frame.
  return (
    <Tabs value={tab} onValueChange={selectTab} className="flex h-full min-h-0 flex-col">
      <PageDock
        header={
          <>
            <ProfileHeader
              variant="own"
              user={me}
              onEdit={goEdit}
              onShare={() => void handleShare()}
              onFollowers={goFollowers}
              onFollowing={goFollowing}
            />
            <TabsList>
              {YOU_PROFILE_TABS.map(({ value, label }) => (
                <TabsTrigger key={value} value={value}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </>
        }
      >
        <TabsContent value="reels" className="mt-0">
          {reelsLoading ? (
            <div className="p-4">
              <ReelGridSkeleton count={reelCount} className="gap-1.5 [&>*]:rounded-icon" />
            </div>
          ) : reelsError ? (
            <ErrorState page title="Couldn't Load Reels" onRetry={() => void refetchReels()} />
          ) : reels.length ? (
            <ReelGrid
              className="p-4"
              reels={reels}
              profileId={me.id}
              loadMoreRef={loadMoreReelsRef}
              canLoadMore={canLoadMoreReels}
              loadingMore={loadingMoreReels}
            />
          ) : (
            <EmptyState
              className="px-4 py-10"
              title="No Reels Yet"
              description="Your first one takes about a minute."
              primaryAction={{ label: 'Upload a Reel', onClick: goCreateReel }}
            />
          )}
        </TabsContent>

        <TabsContent value="posts" className="mt-0">
          {postsLoading ? (
            <div className="flex flex-col" aria-busy="true" aria-label="Loading Posts">
              {Array.from({ length: postCount }, (_, i) => (
                <PostSkeleton key={i} className="rounded-none border-0 border-b shadow-none" />
              ))}
            </div>
          ) : postsError ? (
            <ErrorState page title="Couldn't Load Posts" onRetry={() => void refetchPosts()} />
          ) : posts.length ? (
            <div className="flex flex-col">
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  isOwn
                  reelProfileId={me.id}
                  className="border-border-subtle rounded-none border-0 border-b shadow-none"
                />
              ))}
            </div>
          ) : (
            <EmptyState
              className="px-4 py-10"
              title="No Posts Yet"
              description="Share a cricket moment from Create."
              primaryAction={{ label: 'Create a Post', to: APP_PATHS.create }}
            />
          )}
        </TabsContent>

        <TabsContent value="saved" className="mt-0">
          {savedLoading ? (
            <div className="flex flex-col" aria-busy="true" aria-label="Loading Saved">
              {Array.from({ length: postCount }, (_, i) => (
                <PostSkeleton key={i} className="rounded-none border-0 border-b shadow-none" />
              ))}
            </div>
          ) : savedError ? (
            <ErrorState page title="Couldn't Load Saved" onRetry={() => void refetchSaved()} />
          ) : saved.length ? (
            <div className="flex flex-col">
              {saved.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  isOwn={post.author.id === me.id}
                  className="border-border-subtle rounded-none border-0 border-b shadow-none"
                />
              ))}
            </div>
          ) : (
            <EmptyState
              className="px-4 py-10"
              title="No Saved Yet"
              description="Posts you bookmark collect here. Only you can see this tab."
            />
          )}
        </TabsContent>
      </PageDock>
    </Tabs>
  );
}
