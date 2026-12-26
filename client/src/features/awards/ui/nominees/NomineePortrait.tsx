import type { ReactNode } from 'react';

import { nomineeInitials } from '@/features/awards/lib/awardDisplay';
import type { AwardNominee } from '@/features/awards/model/schemas';

import { cn } from '@/shared/lib/cn';
import { MediaFrame } from '@/shared/ui/media';

export type PortraitMark = 'winner' | 'yours' | null;

type Props = {
  nominee: AwardNominee;
  /** Gold ring for the winner, brand ring for the viewer's pick. */
  mark?: PortraitMark;
  /** Name and details over the photo. */
  caption?: ReactNode;
  /** Corner chips (counter, "Your Vote", share). */
  children?: ReactNode;
  priority?: boolean;
  className?: string;
};

/** 3:4 player card: photo (or initials on the themed stage), bottom scrim, ringed when it's the winner or your pick. */
export function NomineePortrait({ nominee, mark = null, caption, children, priority = false, className }: Props) {
  return (
    <MediaFrame
      kind="shopProduct"
      src={nominee.avatarUrl}
      alt=""
      rounded="lg"
      fade
      priority={priority}
      className={cn(
        'isolate ring-1 ring-white/10',
        mark === 'winner' && 'ring-award-gold ring-3',
        mark === 'yours' && 'ring-brand ring-3',
        className
      )}
    >
      {/* Behind the photo, so a slow one shows who it is instead of an empty frame. */}
      <span aria-hidden className="bg-award-stage absolute inset-0 -z-10 grid place-items-center">
        <span className="text-display text-ink/80 font-bold tracking-tight">
          {nomineeInitials(nominee.displayName)}
        </span>
      </span>
      {caption ? (
        <>
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/85 via-black/40 to-transparent"
          />
          <span className="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 p-4 text-white">{caption}</span>
        </>
      ) : null}
      {children}
    </MediaFrame>
  );
}
