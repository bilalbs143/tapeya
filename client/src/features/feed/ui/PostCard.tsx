import { type ReactNode, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
  openAdCta,
  SponsoredCtaButton,
  sponsoredDisplayIdentity,
  SponsoredLabel,
  trackSponsoredClick,
  useSponsoredFeedMetrics,
} from '@/features/ads';
import { confirmBlockUser, useFollowUserMutation, useUnfollowUserMutation } from '@/features/explore';

import { UserIdentity, userProfilePath } from '@/entities/user';

import { cn } from '@/shared/lib/cn';
import { shareLink } from '@/shared/native/share';
import { useAppDispatch } from '@/shared/store/hooks';
import { Button } from '@/shared/ui/Button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/DropdownMenu';
import { BookmarkIcon, CommentIcon, HeartIcon, MoreIcon, PlayFillIcon, RepostIcon, ShareIcon } from '@/shared/ui/icons';
import { MediaFrame } from '@/shared/ui/media';
import { toast } from '@/shared/ui/toast';

import { getFeedTextBackground } from '../lib/composeBackgrounds';
import type { Post, PostPhoto } from '../model/schemas';
import { feedRoutes } from '../routes';
import { ReportSheet } from './ReportSheet';
import { RepostedPostEmbed } from './RepostedPostEmbed';
import { TextPostBackground } from './TextPostBackground';

type PostCardProps = {
  post: Post;
  isOwn?: boolean;
  onLike?: (() => void) | undefined;
  onComment?: (() => void) | undefined;
  onRepost?: (() => void) | undefined;
  repostBusy?: boolean | undefined;
  onSave?: (() => void) | undefined;
  className?: string | undefined;
};

export function PostCard({
  post,
  isOwn = false,
  onLike,
  onComment,
  onRepost,
  repostBusy = false,
  onSave,
  className,
}: PostCardProps) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const articleRef = useRef<HTMLElement>(null);
  const { author, age, body, kind, background, counts, liked, saved, sponsorship, isSponsored } = post;
  const brand = post.brand;
  const identity = sponsoredDisplayIdentity(brand, author);
  const disclosureLabel = sponsorship?.disclosureLabel ?? brand?.disclosureLabel ?? (isSponsored ? 'Sponsored' : null);
  const cta = sponsorship?.cta ?? brand?.cta ?? null;
  const ctaTitle = sponsorship?.title ?? brand?.title ?? identity.name;
  const textBg = kind === 'text' ? getFeedTextBackground(background) : null;
  const href = kind === 'video' ? feedRoutes.reel(post.id) : feedRoutes.post(post.id);
  const commentsHref = `${href}#comments`;
  const authorProfileHref = userProfilePath({ id: author.id, nickname: author.nickname });
  const profileHref = identity.linkToProfile ? authorProfileHref : undefined;
  const showFollow = !isOwn && identity.linkToProfile;
  const [follow, { isLoading: following }] = useFollowUserMutation();
  const [unfollow, { isLoading: unfollowing }] = useUnfollowUserMutation();
  const followBusy = following || unfollowing;
  const [isFollowing, setIsFollowing] = useState(author.following);
  const [reportOpen, setReportOpen] = useState(false);

  useSponsoredFeedMetrics(articleRef, {
    sponsorship,
    surface: 'home_feed',
    // Video posters open on reels — measure views there, not as feed dwell.
    trackView: kind !== 'video',
  });

  async function toggleFollow() {
    const next = !isFollowing;
    setIsFollowing(next);
    try {
      if (next) await follow(author.id).unwrap();
      else await unfollow(author.id).unwrap();
    } catch {
      setIsFollowing(!next);
      toast({ title: 'Could Not Update Follow', tone: 'error' });
    }
  }

  async function share() {
    const url = new URL(href, window.location.origin).toString();
    const snippet = body?.trim().slice(0, 120);
    const result = await shareLink({
      title: `${identity.name} on Tapeya`,
      url,
      ...(snippet ? { text: snippet } : {}),
    });
    if (result === 'copied') toast({ title: 'Link Copied', tone: 'success' });
  }

  async function blockAuthor() {
    await confirmBlockUser({
      dispatch,
      userId: author.id,
      userName: author.name ?? 'this user',
    });
  }

  return (
    <article
      ref={articleRef}
      className={cn('border-border-subtle bg-surface overflow-hidden rounded-card border', className)}
    >
      {kind === 'repost' && post.reposter ? (
        <p className="text-dim flex items-center gap-1.5 px-3.5 pt-3 text-3xs font-semibold">
          <RepostIcon size="xs" strokeWidth={2} className="h-[13px] w-[13px]" aria-hidden />
          <span>
            <Link to={authorProfileHref} className="text-body hover:text-brand-text font-bold">
              {post.reposter.name}
            </Link>{' '}
            reposted
          </span>
        </p>
      ) : null}

      <header className="flex items-center gap-2.5 p-3.5 pb-2.5">
        <UserIdentity
          className="min-w-0 flex-1 items-center"
          user={{ name: identity.name, avatarUrl: identity.avatarUrl, isOfficial: identity.isOfficial }}
          to={profileHref}
          avatarSize="md"
          meta={
            <p className="text-dim text-4xs font-medium">
              {disclosureLabel ? (
                <>
                  <SponsoredLabel label={disclosureLabel} />
                  {age ? <span className="text-dim"> · {age}</span> : null}
                </>
              ) : (
                <>
                  {age}
                  {isOwn ? ' · You' : null}
                </>
              )}
            </p>
          }
        />

        {!isOwn ? (
          <div className="flex shrink-0 items-center gap-1.5">
            {showFollow ? (
              isFollowing ? (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={followBusy}
                  aria-pressed
                  onClick={() => void toggleFollow()}
                >
                  Following
                </Button>
              ) : (
                <Button size="sm" loading={followBusy} aria-pressed={false} onClick={() => void toggleFollow()}>
                  Follow
                </Button>
              )
            ) : null}
            {!isSponsored ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Post Options"
                  className="text-muted hover:bg-surface-raised hover:text-ink grid h-8 w-8 place-items-center rounded-icon"
                >
                  <MoreIcon size="sm" />
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onSelect={() => setReportOpen(true)}>Report Post</DropdownMenuItem>
                  <DropdownMenuItem destructive onSelect={() => void blockAuthor()}>
                    Block {author.name?.trim() || 'User'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        ) : null}
      </header>

      {/* Quote caption on the wrapper (photos/video/repost). Plain text posts use the block below. */}
      {body && kind !== 'text' ? (
        <p className="text-body px-3.5 pb-2.5 text-2xs leading-relaxed whitespace-pre-wrap">{body}</p>
      ) : null}

      {/* Plain text = body only (no box). Styled background_id keeps the centered backdrop. */}
      {kind === 'text' && body ? (
        textBg ? (
          <Link to={href} className="block">
            <TextPostBackground background={textBg} className="min-h-[150px]" rounded={false}>
              <p className={cn('text-pretty whitespace-pre-wrap', textBg.textClass)}>{body}</p>
            </TextPostBackground>
          </Link>
        ) : (
          <Link to={href} className="text-body block max-w-[42ch] px-3.5 pb-2.5 text-sm leading-relaxed">
            <span className="text-pretty whitespace-pre-wrap">{body}</span>
          </Link>
        )
      ) : null}

      {kind === 'photos' ? <PhotoGrid photos={post.photos} href={href} /> : null}

      {kind === 'video' && post.poster ? (
        <Link to={href} className="bg-page-deep relative mt-0 block w-full">
          <MediaFrame
            kind="reelPoster"
            src={post.poster}
            alt=""
            rounded="none"
            fade
            className="w-full max-h-[min(72vh,720px)]"
          >
            <span className="pointer-events-none absolute inset-0 m-auto grid h-[52px] w-[52px] place-items-center rounded-full border-[1.5px] border-white/60 bg-black/50">
              <PlayFillIcon size="md" className="h-5 w-5 fill-white" />
            </span>
            {counts.views > 0 ? (
              <span className="font-mono pointer-events-none absolute bottom-3 left-3 flex min-h-[22px] items-center rounded-chip bg-black/55 px-2 text-4xs font-bold text-white">
                {formatEngagement(counts.views)} views
              </span>
            ) : null}
          </MediaFrame>
        </Link>
      ) : null}

      {kind === 'repost' ? <RepostedPostEmbed original={post.original} /> : null}

      {cta ? (
        <SponsoredCtaButton
          cta={cta}
          title={ctaTitle}
          onClick={() => {
            if (sponsorship?.cta) trackSponsoredClick(sponsorship, 'home_feed', navigate);
            else openAdCta(cta, navigate);
          }}
        />
      ) : null}

      <footer className="border-border-subtle flex items-center justify-between border-t px-2 py-1">
        <div className="flex items-center gap-0.5" role="group" aria-label="Post Actions">
          <ActionIcon
            active={liked}
            activeClass="text-like"
            onClick={onLike}
            label={liked ? 'Unlike' : 'Like'}
            count={counts.likes}
          >
            <HeartIcon size="sm" strokeWidth={1.9} filled={liked} className="h-[18px] w-[18px]" />
          </ActionIcon>
          <ActionIcon
            onClick={onComment}
            label="Comment"
            href={onComment ? undefined : commentsHref}
            count={counts.comments}
          >
            <CommentIcon size="sm" strokeWidth={1.9} className="h-[18px] w-[18px]" />
          </ActionIcon>
          <ActionIcon onClick={() => void share()} label="Share" count={counts.shares}>
            <ShareIcon size="sm" strokeWidth={1.9} className="h-[18px] w-[18px]" />
          </ActionIcon>
        </div>

        <div className="flex items-center gap-0.5">
          {!isSponsored ? (
            <ActionIcon onClick={onRepost} label="Repost" disabled={repostBusy}>
              <RepostIcon size="sm" strokeWidth={1.9} className="h-[18px] w-[18px]" />
            </ActionIcon>
          ) : null}
          <ActionIcon
            active={saved}
            activeClass="text-ink"
            onClick={onSave}
            label={saved ? 'Unsave Post' : 'Save Post'}
          >
            <BookmarkIcon size="sm" strokeWidth={1.9} filled={saved} className="h-[18px] w-[18px]" />
          </ActionIcon>
        </div>
      </footer>

      {!isOwn && !isSponsored ? (
        <ReportSheet
          subject={kind === 'video' ? 'reel' : 'post'}
          postId={post.id}
          open={reportOpen}
          onOpenChange={setReportOpen}
        />
      ) : null}
    </article>
  );
}

function formatEngagement(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function ActionIcon({
  children,
  label,
  count,
  onClick,
  href,
  active,
  activeClass,
  disabled,
}: {
  children: ReactNode;
  label: string;
  count?: number | undefined;
  onClick?: (() => void) | undefined;
  href?: string | undefined;
  active?: boolean | undefined;
  activeClass?: string | undefined;
  disabled?: boolean | undefined;
}) {
  const showCount = typeof count === 'number';
  const classes = cn(
    'text-muted hover:bg-surface-raised hover:text-ink inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-icon transition-colors',
    showCount ? 'min-w-9 px-1.5' : 'w-9',
    active && activeClass,
    disabled && 'pointer-events-none opacity-50'
  );

  const inner = (
    <>
      {children}
      {showCount ? (
        <span className="text-dim min-w-3 text-3xs font-semibold tabular-nums">{formatEngagement(count)}</span>
      ) : null}
    </>
  );

  if (href && !onClick) {
    return (
      <Link to={href} aria-label={label} title={label} className={classes}>
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      aria-pressed={active !== undefined ? active : undefined}
      className={classes}
    >
      {inner}
    </button>
  );
}

/** Natural photo aspect — omit img width/height; use `aspectRatio: auto` (DB dims can disagree with file). */
function PhotoGrid({ photos = [], href }: { photos?: PostPhoto[]; href: string }) {
  if (photos.length === 0) return null;

  const shown = photos.slice(0, 4);
  const extra = photos.length - shown.length;

  return (
    <Link
      to={href}
      aria-label={`Post photos, ${photos.length} image${photos.length === 1 ? '' : 's'}`}
      className="block w-full"
    >
      {shown.map((photo, i) => (
        <span key={`${photo.url}-${i}`} className="bg-page-deep relative mt-0 block w-full">
          <img
            src={photo.url}
            alt=""
            className="block h-auto w-full max-w-full"
            style={{ aspectRatio: 'auto' }}
            loading="lazy"
            decoding="async"
          />
          {i === shown.length - 1 && extra > 0 ? (
            <span className="absolute inset-0 grid place-items-center bg-black/55 text-xl font-bold text-white">
              +{extra}
            </span>
          ) : null}
        </span>
      ))}
    </Link>
  );
}
