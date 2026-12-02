import type { UserSummary } from '@/entities/user';
import { userHandle, userLocation, userRoleChips } from '@/entities/user';

import { cn } from '@/shared/lib/cn';
import { Avatar } from '@/shared/ui/Avatar';
import { VerifiedBadge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { ShareIcon } from '@/shared/ui/icons';

type OwnActions = {
  variant: 'own';
  onEdit: () => void;
  onShare: () => void;
  onFollowers?: (() => void) | undefined;
  onFollowing?: (() => void) | undefined;
};

type PublicActions = {
  variant: 'public';
  onShare: () => void;
  onFollowToggle: () => void;
  isFollowing: boolean;
  followLoading?: boolean | undefined;
  onFollowers?: (() => void) | undefined;
  onFollowing?: (() => void) | undefined;
};

type ProfileHeaderProps = {
  user: UserSummary;
  className?: string | undefined;
} & (OwnActions | PublicActions);

export function ProfileHeader(props: ProfileHeaderProps) {
  const { user, className } = props;
  const handle = userHandle(user);
  const location = userLocation(user);
  const chips = userRoleChips(user);

  return (
    <div className={cn('flex flex-col px-4 pt-4 pb-4', className)}>
      <div className="mb-4 flex items-center gap-4">
        <Avatar src={user.avatarUrl ?? undefined} name={user.name ?? handle} size="xl" className="h-16 w-16" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-title-sm font-bold tracking-title text-ink">{user.name ?? handle}</h1>
            <VerifiedBadge isOfficial={user.isOfficial} size="md" />
          </div>
          <p className="text-muted mt-0.5 truncate text-body-sm font-medium">@{handle}</p>
          {location ? <p className="type-meta text-dim mt-0.5">{location}</p> : null}
        </div>
      </div>

      {chips.length ? (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {chips.map((label) => (
            <span
              key={label}
              className="bg-brand/14 text-brand-text inline-flex h-6 items-center rounded-full px-2.5 text-2xs font-semibold"
            >
              {label}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mb-4 grid grid-cols-4 gap-2">
        <Count value={user.followingCount} label="Following" onClick={props.onFollowing} />
        <Count value={user.followersCount} label="Followers" onClick={props.onFollowers} />
        <Count value={user.reelsCount} label="Reels" />
        <Count value={user.postsCount} label="Posts" />
      </div>

      {props.variant === 'own' ? (
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={props.onEdit}>
            Edit Profile
          </Button>
          <Button variant="secondary" onClick={props.onShare}>
            <ShareIcon size="xs" />
            Share
          </Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            variant={props.isFollowing ? 'secondary' : 'primary'}
            className="flex-1"
            loading={Boolean(props.followLoading)}
            aria-pressed={props.isFollowing}
            onClick={props.onFollowToggle}
          >
            {props.isFollowing ? 'Following' : 'Follow'}
          </Button>
          <Button variant="secondary" onClick={props.onShare}>
            <ShareIcon size="xs" />
            Share
          </Button>
        </div>
      )}
    </div>
  );
}

function Count({ value, label, onClick }: { value: number; label: string; onClick?: (() => void) | undefined }) {
  // Same box for tappable and static counts so the row stays on one baseline.
  const box = '-mx-2 flex min-h-11 flex-col justify-center rounded-icon px-2 text-left';
  const inner = (
    <>
      <span className="text-body-lg leading-tight font-bold text-ink tabular-nums">{value.toLocaleString()}</span>
      <span className="type-meta text-muted">{label}</span>
    </>
  );

  if (!onClick) {
    return <div className={box}>{inner}</div>;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(box, 'hover:bg-surface-raised transition-colors duration-120')}
    >
      {inner}
    </button>
  );
}
