import { useMeQuery } from '@/features/auth';
import type { SuggestedUser } from '@/features/explore';
import { useFollowUserMutation, useUnfollowUserMutation } from '@/features/explore';

import { UserIdentity, userProfilePath } from '@/entities/user';

import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { toast } from '@/shared/ui/toast';

type FollowConnectionRowProps = {
  user: SuggestedUser;
  className?: string | undefined;
};

/** Profile follow directory row — @handle meta, no Discover search chrome. */
export function FollowConnectionRow({ user, className }: FollowConnectionRowProps) {
  const { data: me } = useMeQuery();
  const [follow, { isLoading: following }] = useFollowUserMutation();
  const [unfollow, { isLoading: unfollowing }] = useUnfollowUserMutation();
  const busy = following || unfollowing;
  const isSelf = me?.id === user.id;
  const profileHref = userProfilePath({ id: user.id, nickname: user.nickname });
  const handle = user.nickname ? `@${user.nickname}` : user.handle.startsWith('@') ? user.handle : `@${user.handle}`;

  async function toggleFollow() {
    try {
      if (user.following) await unfollow(user.id).unwrap();
      else await follow(user.id).unwrap();
    } catch {
      toast({ title: 'Could Not Update Follow', tone: 'error' });
    }
  }

  return (
    <li className={cn('flex items-center gap-3', className)}>
      <UserIdentity
        className="min-w-0 flex-1 items-center"
        user={{ name: user.name, avatarUrl: user.avatarUrl, isOfficial: user.isOfficial }}
        to={profileHref}
        avatarSize="md"
        meta={<p className="text-dim font-mono truncate text-4xs tracking-[.04em]">{handle}</p>}
      />
      {isSelf ? null : user.following ? (
        <Button size="sm" variant="secondary" loading={busy} aria-pressed onClick={() => void toggleFollow()}>
          Following
        </Button>
      ) : (
        <Button size="sm" variant="secondary" loading={busy} aria-pressed={false} onClick={() => void toggleFollow()}>
          Follow
        </Button>
      )}
    </li>
  );
}
