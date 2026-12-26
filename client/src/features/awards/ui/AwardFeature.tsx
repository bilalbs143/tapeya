import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/shared/ui/Button';
import { ChevronRightIcon } from '@/shared/ui/icons';

import { awardCardCta, awardStats, awardThemeStyle, ballotLine, NO_AWARD_THEME } from '../lib/awardDisplay';
import type { AwardHubCard } from '../model/schemas';
import { awardsRoutes } from '../routes';
import { AwardMedal } from './AwardMedal';
import { AwardPoster } from './AwardPoster';
import { AwardSheen, AwardStage } from './AwardStage';

/** The show that matters now, at the top of the hub. The whole poster is the link. */
export function AwardFeature({ card }: { card: AwardHubCard }) {
  const cta = awardCardCta(card);
  return (
    <article style={awardThemeStyle(card.theme)} className="group relative">
      <AwardPoster
        show={card}
        as="h2"
        stats={[awardStats(card.categoriesCount, card.nomineesCount), ballotLine(card)?.replaceAll(' ', '\u00a0')]
          .filter(Boolean)
          .join(' · ')}
        action={
          <Button asChild className="group-hover:bg-brand-hover px-3 group-active:scale-[.98] xs:px-4">
            <span aria-hidden>
              {cta}
              <ChevronRightIcon size="xs" />
            </span>
          </Button>
        }
      />
      {/* One link over the whole poster, cover included; the button above is only its label. */}
      <Link
        to={awardsRoutes.show(card.slug)}
        aria-label={`${cta}: ${card.name}`}
        className="focus-visible:outline-brand absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2"
      />
    </article>
  );
}

/** Stands in for the poster when no show is running. */
export function AwardIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <AwardStage theme={NO_AWARD_THEME} beams>
      <div className="flex items-start gap-4 px-4 pt-5 pb-7">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 className="text-display-sm text-ink font-bold tracking-tight text-balance">{title}</h2>
          <p className="text-body-sm text-body font-medium">{children}</p>
        </div>
        <AwardMedal size="md" className="-mt-5" />
      </div>
      <AwardSheen />
    </AwardStage>
  );
}
