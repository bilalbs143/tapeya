import type { ComponentProps } from 'react';

import { cn } from '@/shared/lib/cn';

import { awardStageIsLight } from '../lib/awardDisplay';
import type { AwardTheme } from '../model/schemas';

/**
 * Themed award stage: navy chrome (`data-surface='navy'`, same in both app themes) lit by the show's
 * colour, or by the category's when `--award-accent` is set. A light ops background switches the
 * subtree to the light token set so text stays readable.
 * The `--award-*` variables come from `awardThemeStyle` / `categoryAccentStyle` on this element or an ancestor.
 */
type StageProps = ComponentProps<'div'> & {
  theme: AwardTheme;
  /**
   * Optional background art. It is tinted by the theme colours (luminosity blend) and faded out
   * towards the bottom and left, so text and cards always sit on the plain stage colour.
   */
  artworkUrl?: string | null | undefined;
  /** Floodlight beams from above — for heroes, not for cards in a list. */
  beams?: boolean | undefined;
};

export function AwardStage({ theme, artworkUrl, beams = false, className, children, ...props }: StageProps) {
  const light = awardStageIsLight(theme);
  return (
    <div
      data-surface={light ? undefined : 'navy'}
      data-theme={light ? 'light' : undefined}
      className={cn('bg-award-stage text-ink relative isolate overflow-hidden', className)}
      {...props}
    >
      {artworkUrl ? (
        <img
          src={artworkUrl}
          alt=""
          aria-hidden
          decoding="async"
          className={cn(
            'award-artwork pointer-events-none absolute inset-x-0 top-0 -z-10 h-[min(65%,30rem)] w-full object-cover object-[75%_20%] mix-blend-luminosity',
            // Kept quiet so any upload, even a bright photo, stays behind the title.
            light ? 'opacity-25' : 'opacity-45 brightness-80'
          )}
        />
      ) : null}
      {beams ? <span aria-hidden className="bg-award-beams pointer-events-none absolute inset-0 -z-10" /> : null}
      {children}
    </div>
  );
}

/** Theme → gold hairline along the bottom edge of a stage. */
export function AwardSheen({ className }: { className?: string }) {
  return <span aria-hidden className={cn('bg-award-sheen absolute inset-x-0 bottom-0 h-1', className)} />;
}

/** Oversized "AWARDS" fading into the floor of a hero. Drawn as SVG so it always spans the stage exactly. */
export function AwardWordmark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 320 58"
      className={cn('text-ink pointer-events-none absolute inset-x-0 -bottom-1 -z-10 w-full', className)}
    >
      <defs>
        <linearGradient id="award-wordmark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.06" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <text
        x="160"
        y="57"
        textAnchor="middle"
        textLength="312"
        lengthAdjust="spacingAndGlyphs"
        fontSize="72"
        fontWeight="700"
        fill="url(#award-wordmark)"
      >
        AWARDS
      </text>
    </svg>
  );
}
