import { confirm } from '@/shared/dialogs/helpers';

/** Shared delete confirm for feed posts and reels. */
export function confirmDeletePost(kind: 'post' | 'reel' = 'post'): Promise<boolean> {
  const noun = kind === 'reel' ? 'Reel' : 'Post';
  return confirm({
    title: `Delete ${noun}?`,
    message: 'This cannot be undone.',
    confirmLabel: 'Delete',
    tone: 'danger',
  });
}
