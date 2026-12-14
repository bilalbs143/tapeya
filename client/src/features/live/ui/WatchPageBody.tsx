import { PageDock, ScreenBar } from '@/shared/layout';
import { cn } from '@/shared/lib/cn';
import { isIosNativeYoutubeLandscape } from '@/shared/native/youtubeStreamOverlay';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { RotateIcon, ShareIcon } from '@/shared/ui/icons';
import { ImmersiveLandscapeStage } from '@/shared/ui/ImmersiveLandscapeStage';
import { LiveBadge } from '@/shared/ui/LiveBadge';

import { isYoutubeIframePlayback } from '../lib/playback';
import type { LiveStream } from '../model/schemas';
import { ChatDock } from './ChatDock';
import { FloatingHeartsOverlay } from './FloatingHeartsOverlay';
import { LIVE_BANNER_HEIGHT_PX } from './LiveBannerFrame';
import { LiveBreakAd } from './LiveBreakAd';
import { LiveOverlayAd } from './LiveOverlayAd';
import { StreamHostRow } from './StreamHostRow';
import { StreamPlayer } from './StreamPlayer';
import type { useWatchPage } from './useWatchPage';
import { WatchPortraitBanner } from './WatchPortraitBanner';

type WatchPageFlow = ReturnType<typeof useWatchPage>;

type WatchPageBodyProps = {
  flow: WatchPageFlow;
  stream: LiveStream;
};

/** Player stage, host row, banner strip, and chat dock for WatchPage. */
export function WatchPageBody({ flow, stream }: WatchPageBodyProps) {
  const {
    isAuthed,
    me,
    landscape,
    deviceLandscape,
    enterLandscape,
    exitLandscape,
    allowRotate,
    draft,
    setDraft,
    floatingHearts,
    removeHeart,
    canChat,
    comments,
    poster,
    isLive,
    statusLabel,
    viewerLabel,
    viewerCount,
    overlayTake,
    breakTake,
    overlayShowCount,
    dismissTake,
    goLiveList,
    goLoginToWatch,
    send,
    heart,
    handleShare,
  } = flow;

  const iosNativeLandscape = isIosNativeYoutubeLandscape(landscape && isYoutubeIframePlayback(stream.playback));
  const landscapeOverlayVisible = Boolean(landscape && overlayTake);

  const statusOverlay = (
    <div
      className="pointer-events-none absolute inset-x-0 z-20 flex justify-center bg-linear-to-b from-black/55 to-transparent px-3 pt-2.5 pb-8"
      style={{ top: landscapeOverlayVisible ? LIVE_BANNER_HEIGHT_PX : 0 }}
    >
      {stream.status === 'live' ? (
        <LiveBadge
          variant="media"
          viewers={viewerLabel}
          aria-label={viewerLabel ? `Live · ${viewerCount} watching` : 'Live'}
        />
      ) : statusLabel ? (
        <span className="type-overline inline-flex items-center rounded-full bg-black/55 px-1.5 py-0.5 text-white/90 backdrop-blur-[10px]">
          {statusLabel}
        </span>
      ) : null}
    </div>
  );

  return (
    <PageDock
      body="fill"
      padKeyboard={!landscape}
      header={
        !landscape ? (
          <ScreenBar
            title={stream.title}
            subtitle={stream.host.name.trim() || 'Live Stream'}
            onBack={goLiveList}
            slideTitle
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
            iosNativeLandscape={iosNativeLandscape}
            onExit={exitLandscape}
            // Clear the 80px banner — default top-3 would sit on the creative.
            exitTopPx={landscapeOverlayVisible ? LIVE_BANNER_HEIGHT_PX + 12 : undefined}
            overlay={
              <>
                {statusOverlay}
                {/* Landscape: top-of-player banner when a paid overlay take is live — no house fallback. */}
                {landscapeOverlayVisible && overlayTake ? (
                  <LiveOverlayAd
                    key={`${overlayTake.id}:${overlayShowCount}`}
                    take={overlayTake}
                    onDismiss={dismissTake}
                    layout="landscape"
                    showCount={overlayShowCount}
                  />
                ) : null}
                {breakTake ? <LiveBreakAd key={breakTake.id} take={breakTake} /> : null}
              </>
            }
          >
            <StreamPlayer
              status={String(stream.status)}
              playback={stream.playback}
              posterUrl={poster}
              fill
              title={stream.title}
              landscape={landscape}
              suppressed={Boolean(breakTake)}
            />
          </ImmersiveLandscapeStage>
          {!landscape && !breakTake ? <FloatingHeartsOverlay hearts={floatingHearts} onHeartEnd={removeHeart} /> : null}
          {!landscape && !isAuthed && stream.status === 'live' && !stream.playback ? (
            <div className="absolute inset-0 z-10 grid place-items-center bg-black/55 px-6 text-center">
              <div>
                <p className="text-body-sm font-bold text-white">Sign In to Watch</p>
                <Button className="mt-3" onClick={goLoginToWatch}>
                  Sign In
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        {!landscape ? (
          <>
            {/* Opaque under iOS YouTube underlay — page-dock is punched transparent. */}
            <div className="bg-surface border-border-subtle flex shrink-0 items-center gap-1 border-b px-3 py-1.5">
              <div className="min-w-0 flex-1">
                {/* Title lives in ScreenBar — host row stays name + live only. */}
                <StreamHostRow host={stream.host} isLive={isLive} linkProfile compact />
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <IconButton size="sm" variant="ghost" label="Share" onClick={() => void handleShare(stream)}>
                  <ShareIcon size="sm" />
                </IconButton>
                {allowRotate ? (
                  <IconButton
                    size="sm"
                    variant="ghost"
                    label="Rotate to Landscape"
                    onClick={enterLandscape}
                    className="tab:hidden"
                  >
                    <RotateIcon size="sm" />
                  </IconButton>
                ) : null}
              </div>
            </div>

            <WatchPortraitBanner take={overlayTake} onDismiss={dismissTake} showCount={overlayShowCount} />

            <ChatDock
              comments={comments}
              draft={draft}
              onDraft={setDraft}
              onSend={() => void send()}
              onHeart={heart}
              canChat={canChat}
              user={{
                id: me?.id,
                name: me?.name ?? null,
                nickname: me?.nickname,
                avatarUrl: me?.avatarUrl ?? null,
              }}
              className="min-h-0 flex-1"
            />
          </>
        ) : null}
      </div>
    </PageDock>
  );
}
