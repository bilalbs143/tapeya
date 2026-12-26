import { Link } from 'react-router-dom';

import { awardStageIsLight, winnerNames } from '@/features/awards/lib/awardDisplay';
import { categoryAccentStyle } from '@/features/awards/lib/categoryIdentity';
import {
  type CategoryBallot,
  categoryBallot,
  decisionLabel,
  isFanVoteCategory,
  viewerVoteNotice,
} from '@/features/awards/lib/voteRules';
import type { AwardCategory, AwardNominee } from '@/features/awards/model/schemas';
import { awardsRoutes } from '@/features/awards/routes';

import { SectionHeading } from '@/shared/layout';
import { Alert, Badge, Button } from '@/shared/ui';
import { CheckIcon, ChevronRightIcon, TrophyIcon } from '@/shared/ui/icons';

import { AwardStage } from '../AwardStage';
import { BallotCard } from '../BallotCard';
import { CategoryGlyph } from '../CategoryGlyph';
import { NomineeLineup } from '../nominees/NomineeLineup';
import { AWARD_CATEGORIES_ANCHOR, type AwardSectionContext, type AwardSectionProps, sectionTitle } from './types';

type CardState =
  | { kind: 'vote' }
  | { kind: 'voted'; nominee: AwardNominee | null }
  | { kind: 'winner'; winners: AwardNominee[] }
  | { kind: 'browse'; note: string };

function cardState(category: AwardCategory, ballot: CategoryBallot, awaitingReveal: boolean): CardState {
  if (category.revealed) {
    const winners = category.nominees.filter((n) => n.isWinner);
    if (winners.length > 0) return { kind: 'winner', winners };
  }
  if (ballot.kind === 'open') return { kind: 'vote' };
  if (ballot.kind === 'voted') {
    return { kind: 'voted', nominee: category.nominees.find((n) => n.id === ballot.nomineeId) ?? null };
  }
  if (awaitingReveal) return { kind: 'browse', note: 'Winner to Be Revealed' };
  return { kind: 'browse', note: decisionLabel(category) };
}

/** One category in the lobby: its own colour and glyph, the line-up, and where this viewer stands. */
function CategoryCard({
  category,
  index,
  context,
}: {
  category: AwardCategory;
  index: number;
  context: AwardSectionContext;
}) {
  const { doc, viewer } = context;
  const ballot = categoryBallot(category, doc.show, viewer);
  const awaitingReveal = !category.revealed && (doc.show.status === 'announced' || doc.show.status === 'archived');
  const state = cardState(category, ballot, awaitingReveal);
  const count = category.nominees.length;

  return (
    <Link
      to={awardsRoutes.category(doc.show.slug, category.id)}
      style={{
        ...categoryAccentStyle(category.color, index, awardStageIsLight(doc.show.theme)),
        animationDelay: `${Math.min(index, 5) * 60}ms`,
      }}
      className="animate-award-rise focus-visible:outline-brand block rounded-card transition-[scale] duration-120 ease-standard active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <AwardStage
        theme={doc.show.theme}
        className="border-border-subtle hover:border-award-accent/50 rounded-card border transition-colors duration-120 ease-standard"
      >
        <span aria-hidden className="bg-award-accent absolute inset-x-0 top-0 h-0.75" />
        <span className="flex items-center gap-3 px-4 pt-4 pb-3">
          <CategoryGlyph category={category} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-title-sm font-bold tracking-tight text-[var(--award-title,var(--c-ink))]">
              {category.title}
            </span>
            {category.description ? (
              <span className="type-meta text-muted line-clamp-2">{category.description}</span>
            ) : null}
          </span>
          {state.kind === 'voted' ? (
            <Badge variant="brand">
              <CheckIcon size="4xs" />
              Voted
            </Badge>
          ) : null}
        </span>
        {count > 0 ? (
          <NomineeLineup
            nominees={category.nominees}
            focusIds={
              state.kind === 'winner'
                ? state.winners.map((n) => n.id)
                : ballot.kind === 'voted'
                  ? [ballot.nomineeId]
                  : []
            }
          />
        ) : null}
        <span className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5">
          <CardStatus state={state} count={count} />
          <ChevronRightIcon size="xs" className="text-muted shrink-0" />
        </span>
      </AwardStage>
    </Link>
  );
}

function CardStatus({ state, count }: { state: CardState; count: number }) {
  const nominees = count === 0 ? 'Nominees Soon' : `${count} ${count === 1 ? 'Nominee' : 'Nominees'}`;
  switch (state.kind) {
    case 'vote':
      return (
        <span className="type-meta text-muted flex min-w-0 flex-1 items-center justify-between gap-3">
          {nominees}
          <span className="text-brand-text text-body-sm font-bold">Vote Now</span>
        </span>
      );
    case 'voted':
      return (
        <span className="type-meta text-muted min-w-0 truncate">
          {state.nominee ? (
            <>
              Your Vote <span className="text-ink font-semibold">{state.nominee.displayName}</span>
            </>
          ) : (
            'Your Vote Is In'
          )}
        </span>
      );
    case 'winner':
      return (
        <span className="type-meta text-award-gold-text flex min-w-0 items-center gap-1.5">
          <TrophyIcon size="2xs" className="shrink-0" />
          <span className="truncate">
            {state.winners.length > 1 ? 'Winners' : 'Winner'}{' '}
            <span className="text-ink font-semibold">{winnerNames(state.winners)}</span>
          </span>
        </span>
      );
    case 'browse':
      return (
        <span className="type-meta text-muted">
          {nominees} · {state.note}
        </span>
      );
  }
}

/** Category lobby — the viewer's ballot, then a card per category. Voting happens on the category page. */
export function CategoriesSection({ section, context }: AwardSectionProps) {
  const { doc, viewer, onRetryViewer } = context;
  const notice = viewerVoteNotice(doc.show, viewer, doc.categories.some(isFanVoteCategory));

  return (
    <section id={AWARD_CATEGORIES_ANCHOR} className="flex scroll-mt-4 flex-col px-4">
      <SectionHeading>{sectionTitle(section, 'Categories')}</SectionHeading>
      {onRetryViewer && doc.show.votingOpen ? (
        <Alert
          tone="danger"
          title="Couldn't Load Your Ballot"
          description="Check your connection and try again to vote."
          action={
            <Button variant="secondary" size="sm" onClick={onRetryViewer}>
              Try Again
            </Button>
          }
          className="mb-3"
        />
      ) : null}
      {notice ? <Alert tone="info" description={notice} className="mb-3" /> : null}
      <BallotCard doc={doc} viewer={viewer} className="mb-3" />
      {doc.categories.length > 0 ? (
        <div className="flex flex-col gap-3">
          {doc.categories.map((category, index) => (
            <CategoryCard key={category.id} category={category} index={index} context={context} />
          ))}
        </div>
      ) : (
        <p className="type-meta text-muted">Categories will be announced soon.</p>
      )}
    </section>
  );
}
