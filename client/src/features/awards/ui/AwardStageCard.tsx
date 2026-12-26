import { Link } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';

import { awardClock, awardPhase, awardThemeStyle, ballotLine } from '../lib/awardDisplay';
import type { AwardHubCard } from '../model/schemas';
import { awardsRoutes } from '../routes';
import { AwardEnvelope, AwardLaurel } from './AwardEmblem';
import { AwardMedal } from './AwardMedal';
import { AwardSheen, AwardStage } from './AwardStage';

/**
 * Every show below the hub's poster: its own stage with the name, the emblem of where it stands (or its
 * cover), and a scoreboard strip of figures. The whole card is the link.
 */
export function AwardStageCard({ card, now, delay = 0 }: { card: AwardHubCard; now: number; delay?: number }) {
  const phase = awardPhase(card, now);
  const clock = awardClock(card, now);
  const ballot = ballotLine(card);
  const cover = card.coverUrl;

  return (
    <Link
      to={awardsRoutes.show(card.slug)}
      style={{ ...awardThemeStyle(card.theme), animationDelay: `${delay}ms` }}
      className="animate-award-rise focus-visible:outline-brand block rounded-card transition-[scale] duration-120 ease-standard active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <AwardStage theme={card.theme} beams={!cover} className="border-border-subtle rounded-card border">
        {cover ? (
          <>
            <img src={cover} alt="" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover" />
            {/* Solid on the left, where the text sits, so any photo works. */}
            <span
              aria-hidden
              className="absolute inset-0 -z-10 bg-linear-to-r from-[var(--award-stage,var(--c-surface-navy))] from-45% to-[var(--award-stage,var(--c-surface-navy))]/40"
            />
          </>
        ) : null}
        <span className="flex min-h-28 items-center gap-4 px-4 py-4">
          <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <span className="text-title line-clamp-3 font-bold tracking-tight text-balance text-[var(--award-title,var(--c-ink))]">
              {card.name}
            </span>
            {ballot ? <span className="type-meta text-muted">{ballot}</span> : null}
          </span>
          {cover ? null : phase === 3 ? (
            <AwardLaurel className="w-22" />
          ) : phase === 2 ? (
            <AwardEnvelope className="mr-1 w-22" />
          ) : (
            <AwardMedal className="-mt-8 mr-2 self-start" />
          )}
        </span>
        {card.categoriesCount > 0 ? (
          <span
            className={cn(
              'border-border-subtle divide-border-subtle bg-award-dots flex divide-x border-t pb-1',
              cover && 'bg-[var(--award-stage,var(--c-surface-navy))]/85'
            )}
          >
            <Figure label={card.categoriesCount === 1 ? 'Category' : 'Categories'} value={card.categoriesCount} />
            <Figure label={card.nomineesCount === 1 ? 'Nominee' : 'Nominees'} value={card.nomineesCount} />
            {clock ? <Figure label={clock.label} value={clock.value} urgent={clock.urgent} /> : null}
          </span>
        ) : null}
        <AwardSheen />
      </AwardStage>
    </Link>
  );
}

function Figure({ label, value, urgent = false }: { label: string; value: string | number; urgent?: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col items-center px-2 py-2 text-center">
      <span className={cn('type-stat text-body-sm', urgent ? 'text-warning-soft' : 'text-ink')}>{value}</span>
      <span className="type-meta text-muted">{label}</span>
    </span>
  );
}
