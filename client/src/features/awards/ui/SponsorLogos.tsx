import { cn } from '@/shared/lib/cn';
import { Avatar } from '@/shared/ui/Avatar';

import { safeExternalUrl } from '../lib/awardDisplay';
import type { AwardSponsor } from '../model/schemas';

type SponsorLogosProps = {
  sponsors: AwardSponsor[];
  className?: string | undefined;
};

/** Sponsor logos; ones with a URL open it in a new tab / the system browser. */
export function SponsorLogos({ sponsors, className }: SponsorLogosProps) {
  if (sponsors.length === 0) return null;

  return (
    <ul className={cn('flex flex-wrap items-center gap-2', className)}>
      {sponsors.map((sponsor) => {
        const href = safeExternalUrl(sponsor.url);
        const tile = (
          <span className="border-border-subtle bg-surface flex min-h-14 items-center gap-2 rounded-panel border px-3 py-2">
            {sponsor.logoUrl ? (
              <img src={sponsor.logoUrl} alt="" loading="lazy" className="h-10 w-auto max-w-32 object-contain" />
            ) : (
              <Avatar crest name={sponsor.name} size="md" aria-hidden />
            )}
            <span className="type-meta text-body max-w-36 truncate">{sponsor.name}</span>
          </span>
        );

        return (
          <li key={sponsor.id}>
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${sponsor.name} (opens in a new tab)`}
                className="block rounded-panel focus-visible:outline-brand hover:opacity-90 focus-visible:outline-2"
              >
                {tile}
              </a>
            ) : (
              tile
            )}
          </li>
        );
      })}
    </ul>
  );
}
