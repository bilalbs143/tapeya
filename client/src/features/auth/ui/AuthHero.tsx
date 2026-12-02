import { cn } from '@/shared/lib/cn';
import { BallChip } from '@/shared/ui/BallChip';
import { LiveBadge } from '@/shared/ui/LiveBadge';

import { AuthScene } from './AuthScene';

/** Sample over for the decorative scorebug — a boundary, a wicket, a six. */
const SAMPLE_OVER = [1, 4, 0, 'W', 6, 2] as const;

/**
 * Illustrated cricket hero with a broadcast scorebug — always dark (navy surface),
 * whatever the app theme, so the white wordmark and overlay chrome stay legible.
 */
/**
 * `compact` — keyboard open: the hero collapses to a slim strip, so the brand stack
 * (wordmark, line, scorebug) drifts up and fades out slowly; it settles back in reverse
 * when the keyboard closes. Reduced motion: fade only.
 */
export function AuthHero({ compact = false, className }: { compact?: boolean; className?: string | undefined }) {
  return (
    <div
      data-surface="navy"
      className={cn('bg-page-deep relative h-full min-h-0 overflow-hidden [container-type:size]', className)}
    >
      <AuthScene />
      {/* Keep sky/floodlights readable; deepen only the lower third for type + sheet blend. */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/78" />

      <div
        className={cn(
          'absolute inset-x-0 bottom-0 flex flex-col gap-2.5 px-5 pb-10 text-white transition-[opacity,translate] duration-500 ease-out motion-reduce:transition-opacity lg:gap-5 lg:px-14 lg:pb-16',
          compact && '-translate-y-10 opacity-0 motion-reduce:translate-y-0 lg:translate-y-0 lg:opacity-100'
        )}
      >
        <img src="/brand/tapeya-logo-dark.png" alt="Tapeya" className="h-9 w-auto self-start object-contain lg:h-20" />

        <p className="text-display-sm lg:text-score font-extrabold tracking-tight">
          Every Ball. Every Ground.
          <br />
          <span className="text-brand-text">Live on Tapeya.</span>
        </p>

        <Scorebug />
      </div>
    </div>
  );
}

/** Broadcast-style "this over" strip — decoration, hidden from screen readers. */
function Scorebug() {
  return (
    <div
      aria-hidden
      className="flex items-center gap-2.5 self-start rounded-full [@media(max-height:700px)]:hidden bg-black/45 py-1.5 pr-2 pl-2.5 ring-1 ring-white/12 backdrop-blur-md"
    >
      <LiveBadge variant="media" />
      <span className="font-mono text-4xs font-bold tracking-eyebrow text-white/70 uppercase">This over</span>
      <span className="flex gap-1">
        {SAMPLE_OVER.map((ball, i) => (
          <BallChip key={i} value={ball} className="h-6 min-w-6 text-3xs lg:h-7 lg:min-w-7 lg:text-2xs" />
        ))}
      </span>
    </div>
  );
}
