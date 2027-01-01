import { useParams, useSearchParams } from 'react-router-dom';

import { ReportSheet } from '@/features/feed';

import { IconButton } from '@/shared/ui/IconButton';
import { ChevronDownIcon } from '@/shared/ui/icons';

import { ReelCommentSheet } from '../ui/ReelCommentSheet';
import { ReelsPageBody } from '../ui/ReelsPageBody';
import { ReelsPageChrome } from '../ui/ReelsPageChrome';
import { useReelsPage } from '../ui/useReelsPage';

/** Remounts when the source or the opened reel changes, so one list's place never carries over to another. */
export default function ReelsPage() {
  const { id } = useParams<{ id?: string }>();
  const [params] = useSearchParams();
  const profileId = Number(params.get('profile')) || null;
  return <ReelsPlayer key={`${profileId}:${id}`} profileId={profileId} />;
}

/** Reels player — phone: vertical snap; desk: boxed 9:16 with prev/next. */
function ReelsPlayer({ profileId }: { profileId: number | null }) {
  const {
    desk,
    feedTab,
    selectTab,
    onBack,
    ordered,
    current,
    active,
    commentsForId,
    setCommentsForId,
    reportForId,
    setReportForId,
    scroller,
    isLoading,
    isError,
    refetch,
    skip,
    isOwn,
    slideHandlers,
  } = useReelsPage(profileId);

  const body = (
    <ReelsPageBody
      desk={desk}
      feedTab={feedTab}
      onSelectTab={selectTab}
      onBack={onBack}
      ordered={ordered}
      current={current}
      active={active}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      scroller={scroller}
      isOwn={isOwn}
      slideHandlers={slideHandlers}
    />
  );

  // Scoped dark tokens (like overlay BottomNav) — page bg, skeleton, empty/error stay dark
  // even when the app theme is light. Does not flip `<html>`; portals (comments/report) stay app theme.
  return (
    <div data-theme="dark" className="bg-page text-ink relative h-full">
      {desk ? (
        ordered.length ? (
          <div className="flex h-full items-center justify-center gap-3 px-3 py-4">
            <div className="relative aspect-reel-poster h-full w-auto max-w-[calc(100%-3.75rem)] shrink-0 overflow-hidden rounded-card bg-black">
              {body}
            </div>
            <div className="flex shrink-0 flex-col gap-2">
              <IconButton
                label="Previous Reel"
                round
                size="lg"
                variant="outline"
                disabled={active <= 0}
                onClick={() => skip(-1)}
              >
                <ChevronDownIcon size="md" className="rotate-180" />
              </IconButton>
              <IconButton
                label="Next Reel"
                round
                size="lg"
                variant="outline"
                disabled={active >= ordered.length - 1}
                onClick={() => skip(1)}
              >
                <ChevronDownIcon size="md" />
              </IconButton>
            </div>
          </div>
        ) : (
          // Empty / error / loading use dark page tokens — not the black player card.
          body
        )
      ) : (
        <>
          {body}
          {/* Tabs stay mounted on empty/loading so Following / Saved remain switchable. */}
          {ordered.length ? (
            <ReelsPageChrome desk={false} feedTab={feedTab} onSelectTab={selectTab} onBack={onBack} />
          ) : null}
        </>
      )}

      <ReelCommentSheet
        reelId={current?.id ?? null}
        open={commentsForId != null && commentsForId === current?.id}
        onOpenChange={(open) => {
          if (!open) setCommentsForId(null);
          else if (current) setCommentsForId(current.id);
        }}
        commentsCount={current?.comments}
      />

      <ReportSheet
        subject="reel"
        postId={current?.id ?? null}
        open={reportForId != null && reportForId === current?.id && !current?.isSponsored}
        onOpenChange={(open) => {
          if (!open) setReportForId(null);
          else if (current && !current.isSponsored) setReportForId(current.id);
        }}
      />
    </div>
  );
}
