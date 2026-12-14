import { sponsoredDisplayIdentity } from '@/features/ads';

import { UserAvatar, userProfilePath } from '@/entities/user';

import { cn } from '@/shared/lib/cn';
import { BookmarkIcon, CommentIcon, FlagIcon, HeartIcon, ShareIcon, TrashIcon } from '@/shared/ui/icons';

import type { Reel } from '../model/schemas';

type ReelActionsProps = {
  reel: Reel;
  isOwn: boolean;
  onLike: () => void;
  onFollow: () => void;
  onComments: () => void;
  onReport: () => void;
  onDelete?: (() => void) | undefined;
  onSave: () => void;
  onShare: () => void;
  className?: string | undefined;
};

export function ReelActions({
  reel,
  isOwn,
  onLike,
  onFollow,
  onComments,
  onReport,
  onDelete,
  onSave,
  onShare,
  className,
}: ReelActionsProps) {
  const identity = sponsoredDisplayIdentity(reel.brand, reel.author);
  const profileHref =
    identity.linkToProfile && reel.author.id != null
      ? userProfilePath({ id: reel.author.id, nickname: reel.author.nickname })
      : undefined;
  const showFollow = !isOwn && identity.linkToProfile && !reel.author.following;

  return (
    <div className={cn('flex flex-col items-center gap-4', className)}>
      <span className={cn('relative block', showFollow && 'mb-1.5')}>
        <UserAvatar
          user={{ name: identity.name, avatarUrl: identity.avatarUrl }}
          size="md"
          to={profileHref}
          className="w-11 shadow-[0_2px_10px_rgba(0,0,0,0.45)] ring-[1.5px] ring-white/70"
        />
        {showFollow ? (
          <button
            type="button"
            onClick={onFollow}
            aria-label={`Follow ${identity.name}`}
            className="bg-brand absolute -bottom-1.5 left-1/2 grid h-4 w-4 -translate-x-1/2 place-items-center rounded-full text-4xs font-bold text-white ring-2 ring-black"
          >
            +
          </button>
        ) : null}
      </span>

      <button
        type="button"
        onClick={onLike}
        className="flex flex-col items-center gap-0.5"
        aria-label={reel.liked ? 'Unlike' : 'Like'}
        aria-pressed={reel.liked}
      >
        <HeartIcon size="xl" filled={reel.liked} className={reel.liked ? 'text-like' : 'text-white'} />
        <span className="font-mono text-4xs font-bold text-white">{reel.likes}</span>
      </button>

      <button type="button" onClick={onComments} className="flex flex-col items-center gap-0.5" aria-label="Comments">
        <CommentIcon size="xl" className="text-white" />
        <span className="font-mono text-4xs font-bold text-white">{reel.comments}</span>
      </button>

      <button type="button" aria-label="Share" className="text-white" onClick={onShare}>
        <ShareIcon size="xl" />
      </button>

      <button
        type="button"
        aria-label={reel.saved ? 'Unsave reel' : 'Save reel'}
        aria-pressed={reel.saved}
        className="text-white"
        onClick={onSave}
      >
        <BookmarkIcon size="xl" filled={reel.saved} />
      </button>

      {onDelete ? (
        <button type="button" aria-label="Delete Reel" className="text-danger-text" onClick={onDelete}>
          <TrashIcon size="xl" />
        </button>
      ) : !reel.isSponsored ? (
        <button type="button" aria-label="Report Reel" className="text-danger-text" onClick={onReport}>
          <FlagIcon size="xl" />
        </button>
      ) : null}
    </div>
  );
}
