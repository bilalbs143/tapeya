import { useId } from 'react';

import { cn } from '@/shared/lib/cn';

const SIZE = { sm: 'w-12', md: 'w-18', lg: 'w-28' } as const;

/**
 * The award mark: a gold medal on a ribbon in the show's colours. Decorative. `ribbon={false}` leaves
 * the coin alone for tight spots (hub cards, podium).
 */
export function AwardMedal({
  size = 'md',
  ribbon = true,
  className,
}: {
  size?: keyof typeof SIZE;
  ribbon?: boolean;
  className?: string;
}) {
  const id = useId();
  const coin = `${id}-coin`;
  const clip = `${id}-clip`;
  return (
    <span aria-hidden className={cn('relative block shrink-0', SIZE[size], className)}>
      <span className="bg-award-glow absolute inset-x-[-30%] bottom-[-25%] block aspect-square [--award-glow:var(--c-award-gold)] opacity-60" />
      <svg viewBox={ribbon ? '0 0 100 130' : '0 30 100 100'} className="relative block w-full overflow-visible">
        <defs>
          <linearGradient id={coin} x1="0.15" y1="0" x2="0.85" y2="1">
            <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--c-award-gold) 55%, white)' }} />
            <stop offset="0.5" style={{ stopColor: 'var(--c-award-gold)' }} />
            <stop offset="1" style={{ stopColor: 'var(--c-award-gold-deep)' }} />
          </linearGradient>
          <clipPath id={clip}>
            <circle cx="50" cy="80" r="46" />
          </clipPath>
        </defs>
        {ribbon ? (
          <>
            <path d="M22 0h24l14 42H38Z" className="fill-award-accent" />
            <path d="M78 0H54L40 42h22Z" className="fill-award-gold" />
          </>
        ) : null}
        <circle cx="50" cy="80" r="46" fill={`url(#${coin})`} />
        <circle cx="50" cy="80" r="37" fill="none" className="stroke-white/55" strokeWidth="1.5" />
        <circle
          cx="50"
          cy="80"
          r="41.5"
          fill="none"
          className="stroke-award-gold-deep/50"
          strokeWidth="1.5"
          strokeDasharray="1 4"
        />
        <g
          transform="translate(27.5 57.5) scale(1.9)"
          fill="none"
          className="stroke-media-ink"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 5H4a1 1 0 0 0-1 1v1a4 4 0 0 0 4 4M17 5h3a1 1 0 0 1 1 1v1a4 4 0 0 1-4 4" />
        </g>
        <g clipPath={`url(#${clip})`}>
          {/* The group stays put; only the band moves, so it is always cut to the coin. */}
          <path d="M34 30h16L30 130H14Z" className="animate-award-shine fill-white/45 [transform-box:view-box]" />
        </g>
      </svg>
    </span>
  );
}
