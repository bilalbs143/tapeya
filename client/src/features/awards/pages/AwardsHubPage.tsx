import { useNavigate } from 'react-router-dom';

import { getApiErrorMessage } from '@/shared/api/errors';
import { APP_PATHS } from '@/shared/config/paths';
import { DockScreen, SectionHeading } from '@/shared/layout';
import { ErrorState, Skeleton } from '@/shared/ui/states';

import { useGetAwardsHubQuery } from '../api/awardsApi';
import { groupHubShows } from '../lib/hubGroups';
import { useAwardWindowRefresh } from '../lib/useAwardWindowRefresh';
import { useNow } from '../lib/useNow';
import type { AwardHubCard, AwardsHub } from '../model/schemas';
import { AwardFeature, AwardIntro } from '../ui/AwardFeature';
import { AwardStageCard } from '../ui/AwardStageCard';
import { HowAwardsWork } from '../ui/HowAwardsWork';

/** Type C hub — the show that matters now as a poster, then the rest by what a fan can do with them. */
export default function AwardsHubPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError, error, refetch } = useGetAwardsHubQuery();
  useAwardWindowRefresh(data?.current ?? []);

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate(APP_PATHS.home);
  };

  return (
    <DockScreen title="Fan Awards" subtitle="Vote for Your Favourites" onBack={goBack}>
      {isLoading ? (
        <div className="flex flex-col gap-5 pb-6" aria-busy="true" aria-label="Loading Fan Awards">
          <Skeleton className="h-80 w-full rounded-none" />
          <div className="flex flex-col gap-3 px-4">
            <Skeleton className="h-44 w-full rounded-card" />
            <Skeleton className="h-44 w-full rounded-card" />
          </div>
        </div>
      ) : isError ? (
        <ErrorState
          page
          title="Couldn't Load Fan Awards"
          description={getApiErrorMessage(error, 'Please try again.')}
          onRetry={() => void refetch()}
        />
      ) : data ? (
        <HubContent hub={data} />
      ) : null}
    </DockScreen>
  );
}

function HubContent({ hub }: { hub: AwardsHub }) {
  const now = useNow();
  const { featured, sections } = groupHubShows(hub.current, now);

  return (
    <div className="flex flex-col gap-5 pb-6">
      {featured ? (
        <AwardFeature card={featured} />
      ) : hub.past.length > 0 ? (
        <AwardIntro title="The Next Show Is on Its Way">
          Fans pick the season&apos;s best. Until voting opens, look back at past winners.
        </AwardIntro>
      ) : (
        <>
          <AwardIntro title="No Award Shows Yet">
            When a Fan Awards show goes live, you&apos;ll find it here.
          </AwardIntro>
          <HowAwardsWork />
        </>
      )}
      {sections.map(({ id, title, cards }) => (
        <ShowSection key={id} title={title} cards={cards} now={now} />
      ))}
      <ShowSection title="Past Shows" cards={hub.past} now={now} />
    </div>
  );
}

function ShowSection({ title, cards, now }: { title: string; cards: AwardHubCard[]; now: number }) {
  if (cards.length === 0) return null;
  return (
    <section className="px-4">
      <SectionHeading>{title}</SectionHeading>
      <div className="flex flex-col gap-3">
        {cards.map((card, i) => (
          <AwardStageCard key={card.slug} card={card} now={now} delay={Math.min(i, 5) * 60} />
        ))}
      </div>
    </section>
  );
}
