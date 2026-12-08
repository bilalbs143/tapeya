import { Link } from 'react-router-dom';

import { VodMidrollWall, VodOverlayBanner, VodPrerollWall } from '@/features/ads';
import { CommentComposer, CommentThread } from '@/features/feed';
import { UploadVideoPlayer, YoutubeProxyPlayer } from '@/features/live';

import { PageDock, ScreenBar } from '@/shared/layout';
import { cn } from '@/shared/lib/cn';
import { isIosNativeYoutubeLandscape } from '@/shared/native/youtubeStreamOverlay';
import { Button } from '@/shared/ui/Button';
import { PlayFillIcon } from '@/shared/ui/icons';
import { ImmersiveLandscapeStage } from '@/shared/ui/ImmersiveLandscapeStage';
import { MediaActionRow } from '@/shared/ui/MediaActionRow';
import { CommentRowSkeleton, EmptyState, ErrorState, SKELETON } from '@/shared/ui/states';

import { entertainmentEpisodeBadge } from '../lib/entertainmentDetail';
import { entertainmentPaths } from '../lib/entertainmentPaths';
import type { DramaEpisode } from '../model/schemas';
import { useEntertainmentEpisodeDetail } from './useEntertainmentEpisodeDetail';

type EntertainmentEpisodeDetailProps = {
  episode: DramaEpisode;
  routeSerialId: number;
};

/** Episode player, meta/actions, and comments column. */
export function EntertainmentEpisodeDetail({ episode, routeSerialId }: EntertainmentEpisodeDetailProps) {
  const {
    navigate,
    userId,
    me,
    composerInputRef,
    commentsLoading,
    commentsError,
    refetchComments,
    playing,
    showingPreroll,
    showingMidroll,
    awaitingContinue,
    activeMidrollCue,
    preroll,
    overlay,
    midroll,
    playSession,
    landscape,
    deviceLandscape,
    exitLandscape,
    hasVideo,
    youtubeSrc,
    isUpload,
    poster,
    startPlayback,
    finishPreroll,
    finishMidroll,
    onContentTimeUpdate,
    onContentDuration,
    backTo,
    comments,
    commentsTotal,
    draft,
    setDraft,
    replyTo,
    setReplyTo,
    sending,
    startReply,
    sendComment,
    toggleCommentLike,
    removeComment,
    loadReplies,
    episodeActions,
  } = useEntertainmentEpisodeDetail({ episode, routeSerialId });
  const commentSkeletonCount = SKELETON.comments;

  // Dock-fill: player + meta stay put; comments scroll; composer in footer.
  return (
    <PageDock
      body="fill"
      padKeyboard={!landscape}
      header={
        !landscape ? (
          <ScreenBar
            title="Episode"
            subtitle={episode.serial?.title ?? 'Entertainment'}
            onBack={() => navigate(backTo)}
          />
        ) : undefined
      }
      footer={
        !landscape ? (
          <CommentComposer
            edge
            className="shrink-0"
            user={{
              id: me?.id,
              name: me?.name ?? null,
              nickname: me?.nickname,
              avatarUrl: me?.avatarUrl ?? null,
            }}
            draft={draft}
            onDraftChange={setDraft}
            replyTo={replyTo}
            onCancelReply={() => {
              setReplyTo(null);
              setDraft('');
            }}
            onSend={() => void sendComment()}
            sending={sending}
            inputRef={composerInputRef}
          />
        ) : undefined
      }
      className={landscape ? 'overflow-visible' : undefined}
    >
      <div className={cn('flex min-h-0 flex-1 flex-col', landscape ? 'overflow-visible' : 'overflow-hidden')}>
        <div className={cn('relative shrink-0 overflow-hidden tab:rounded-field', landscape && 'overflow-visible')}>
          <ImmersiveLandscapeStage
            landscape={landscape}
            deviceLandscape={deviceLandscape}
            iosNativeLandscape={isIosNativeYoutubeLandscape(landscape && playing && Boolean(youtubeSrc))}
            onExit={exitLandscape}
          >
            {!playing && poster ? (
              <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : null}
            {!playing && !poster ? (
              <div className="absolute inset-0 bg-[linear-gradient(150deg,var(--color-brand-deep),var(--color-page-deep))]" />
            ) : null}
            {playing && youtubeSrc ? (
              <YoutubeProxyPlayer
                key={playSession}
                src={youtubeSrc}
                title={episode.title}
                posterUrl={poster}
                controls
                landscape={landscape}
              />
            ) : null}
            {playing && isUpload && episode.videoUrl ? (
              <UploadVideoPlayer
                key={playSession}
                src={episode.videoUrl}
                posterUrl={poster}
                suppressed={showingMidroll}
                suppressMode="pause"
                onTimeUpdate={onContentTimeUpdate}
                onDuration={onContentDuration}
              />
            ) : null}
            {showingPreroll && preroll ? (
              <VodPrerollWall
                key={`preroll-${playSession}`}
                slot={preroll}
                onFinished={finishPreroll}
                metricOccurrence={playSession}
              />
            ) : null}
            {showingMidroll && midroll && activeMidrollCue != null ? (
              <VodMidrollWall
                key={`midroll-${activeMidrollCue}`}
                slot={midroll}
                onFinished={finishMidroll}
                metricOccurrence={activeMidrollCue}
              />
            ) : null}
            {!playing && !showingPreroll ? (
              <button
                type="button"
                onClick={startPlayback}
                disabled={!hasVideo}
                aria-label={!hasVideo ? 'No video available' : awaitingContinue ? 'Continue Watching' : 'Play Video'}
                className="absolute inset-0 z-10 grid place-items-center bg-black/25 disabled:cursor-default"
              >
                {hasVideo ? (
                  <span className="flex h-[54px] items-center gap-2.5 rounded-full bg-black/55 px-5 text-2xs font-bold text-white backdrop-blur-[10px]">
                    <PlayFillIcon size="xs" />
                    {awaitingContinue ? 'Continue Watching' : 'Play Video'}
                  </span>
                ) : null}
              </button>
            ) : null}
          </ImmersiveLandscapeStage>
          {!landscape && episode.episodeNumber > 0 ? (
            <span className="bg-brand pointer-events-none absolute bottom-1 left-1 z-20 rounded-chip px-1.5 py-0.5 font-mono text-4xs font-bold text-white">
              {entertainmentEpisodeBadge(episode.episodeNumber)}
            </span>
          ) : null}
        </div>

        {playing && overlay && !showingMidroll && !landscape ? <VodOverlayBanner slot={overlay} /> : null}

        {!landscape ? (
          <>
            <div className="border-border-subtle shrink-0 border-b px-4 py-3">
              <h1 className="line-clamp-2 text-title-sm leading-snug font-bold text-ink">{episode.title}</h1>

              <MediaActionRow className="mt-3" actions={episodeActions} />

              {episode.prevEpisodeId != null || episode.nextEpisodeId != null ? (
                <div className="mt-3 flex gap-2">
                  {episode.prevEpisodeId != null && Number.isFinite(routeSerialId) ? (
                    <Button asChild variant="secondary" size="sm" className="flex-1">
                      <Link to={entertainmentPaths.episode(routeSerialId, episode.prevEpisodeId)}>Previous</Link>
                    </Button>
                  ) : null}
                  {episode.nextEpisodeId != null && Number.isFinite(routeSerialId) ? (
                    <Button asChild size="sm" className="flex-1">
                      <Link to={entertainmentPaths.episode(routeSerialId, episode.nextEpisodeId)}>Next</Link>
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <h2 className="type-overline text-muted flex shrink-0 items-center px-4 pt-3 pb-2">
                Comments{commentsTotal > 0 ? ` · ${commentsTotal}` : ''}
              </h2>

              <div data-scroll-to-top className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3">
                {commentsLoading ? (
                  <div className="flex flex-col gap-3.5 py-2" aria-busy="true" aria-label="Loading Comments">
                    {Array.from({ length: commentSkeletonCount }, (_, i) => (
                      <CommentRowSkeleton key={i} />
                    ))}
                  </div>
                ) : null}

                {commentsError ? (
                  <ErrorState title="Couldn't Load Comments" onRetry={() => void refetchComments()} />
                ) : null}

                {!commentsLoading && !commentsError && comments.length === 0 ? (
                  <EmptyState title="No Comments Yet" description="Be the first to comment." />
                ) : null}

                {!commentsLoading && !commentsError && comments.length > 0 ? (
                  <CommentThread
                    comments={comments}
                    viewerUserId={userId}
                    onReply={startReply}
                    onLike={(c) => void toggleCommentLike(c)}
                    onDelete={(c) => void removeComment(c)}
                    onLoadReplies={loadReplies}
                  />
                ) : null}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </PageDock>
  );
}
