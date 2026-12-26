import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { getApiErrorMessage, isNotFoundError } from '@/shared/api/errors';
import { DockScreen, SectionHeading } from '@/shared/layout';
import { cn } from '@/shared/lib/cn';
import { Avatar, Button, IconButton, StickyActionBar } from '@/shared/ui';
import { chipVariants } from '@/shared/ui/Chip';
import { CheckIcon, InfoIcon, LockIcon, ShareIcon, TrophyIcon } from '@/shared/ui/icons';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui/states';

import { useGetAwardShowQuery, useGetAwardViewerQuery } from '../api/awardsApi';
import { awardStageIsLight, awardThemeStyle, stageArtworkFor } from '../lib/awardDisplay';
import { type AwardSharePayload, categorySharePayload, nomineeSharePayload } from '../lib/awardShare';
import { categoryAccentStyle } from '../lib/categoryIdentity';
import { useAwardCeremonyChannel } from '../lib/useAwardCeremonyChannel';
import { useAwardWindowRefresh } from '../lib/useAwardWindowRefresh';
import {
  ballotMessage,
  categoryBallot,
  isFanVoteCategory,
  nextOpenCategoryId,
  openCategoryIds,
  viewerVoteNotice,
} from '../lib/voteRules';
import type { AwardCategory, AwardNominee, AwardShowDocument, AwardViewer } from '../model/schemas';
import { awardsRoutes } from '../routes';
import { AwardShareSheet } from '../ui/AwardShareSheet';
import { AwardSheen, AwardStage } from '../ui/AwardStage';
import { AwardVoteSheet } from '../ui/AwardVoteSheet';
import { CategoryBoard } from '../ui/CategoryBoard';
import { CategoryResults, WinnerPodium } from '../ui/nominees/CategoryResults';
import type { PortraitMark } from '../ui/nominees/NomineePortrait';
import { NomineeSpotlight } from '../ui/nominees/NomineeSpotlight';
import { SponsorLogos } from '../ui/SponsorLogos';
import { useAwardVote } from '../ui/useAwardVote';

function toId(raw: string | undefined): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** One category: nominees in a portrait spotlight, and the vote for this category. */
export default function AwardCategoryPage() {
  const params = useParams<{ slug: string; categoryId: string; nomineeId: string }>();
  const slug = params.slug ?? '';
  const categoryId = toId(params.categoryId);
  const navigate = useNavigate();
  const { data: doc, isLoading, isError, error, refetch } = useGetAwardShowQuery(slug, { skip: !slug });
  const {
    data: viewer,
    isLoading: viewerLoading,
    isError: viewerFailed,
    isFetching: viewerFetching,
    refetch: refetchViewer,
  } = useGetAwardViewerQuery(slug, { skip: !slug });
  useAwardCeremonyChannel(doc?.show.realtimeChannel, slug);
  useAwardWindowRefresh(doc ? [doc.show] : []);

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate(awardsRoutes.show(slug));
  };

  const category = doc?.categories.find((c) => c.id === categoryId);

  // Wait for `/me` so the spotlight can open on the viewer's own pick.
  if (doc && category && !viewerLoading) {
    return (
      <CategoryScreen
        key={`${category.id}-${params.nomineeId ?? ''}`}
        doc={doc}
        viewer={viewer ?? null}
        category={category}
        initialNomineeId={toId(params.nomineeId)}
        viewerFailed={(viewerFailed || viewerFetching) && !viewer}
        viewerRetrying={viewerFetching}
        onRetryViewer={() => void refetchViewer()}
        onBack={goBack}
      />
    );
  }

  const notFound = !slug || isNotFoundError(error) || (doc != null && category == null);
  return (
    <DockScreen title="Fan Awards" subtitle={doc?.show.name ?? 'Award Category'} onBack={goBack}>
      {isLoading || (category != null && viewerLoading) ? (
        <div className="flex flex-col items-center gap-4 px-4 pt-4 pb-6" aria-busy="true" aria-label="Loading Category">
          <Skeleton className="h-28 w-full rounded-card" />
          <Skeleton className="aspect-shop-product w-3/5 rounded-card" />
          <Skeleton className="h-12 w-3/5 rounded-full" />
        </div>
      ) : notFound ? (
        <EmptyState
          size="lg"
          icon={<TrophyIcon size="md" />}
          title="Category Not Found"
          description="This category may have been removed, or the link is out of date."
          primaryAction={{ label: 'See All Categories', to: slug ? awardsRoutes.show(slug) : awardsRoutes.hub() }}
        />
      ) : isError ? (
        <ErrorState
          page
          title="Couldn't Load This Category"
          description={getApiErrorMessage(error, 'Please try again.')}
          onRetry={() => void refetch()}
        />
      ) : null}
    </DockScreen>
  );
}

type ScreenProps = {
  doc: AwardShowDocument;
  viewer: AwardViewer | null;
  category: AwardCategory;
  initialNomineeId: number | null;
  /** `/me` failed: say so where the Vote button would be. */
  viewerFailed: boolean;
  viewerRetrying: boolean;
  onRetryViewer: () => void;
  onBack: () => void;
};

function CategoryScreen({
  doc,
  viewer,
  category,
  initialNomineeId,
  viewerFailed,
  viewerRetrying,
  onRetryViewer,
  onBack,
}: ScreenProps) {
  const { show } = doc;
  const navigate = useNavigate();
  const { step, ask, confirm, dismiss } = useAwardVote(show.slug);
  const [share, setShare] = useState<AwardSharePayload | null>(null);

  const ballot = categoryBallot(category, show, viewer);
  const votedId = ballot.kind === 'voted' ? ballot.nomineeId : null;
  const nominees = category.nominees;
  const [activeId, setActiveId] = useState<number | null>(
    () =>
      nominees.find((n) => n.id === initialNomineeId)?.id ??
      nominees.find((n) => n.id === votedId)?.id ??
      nominees[0]?.id ??
      null
  );

  const active = nominees.find((n) => n.id === activeId) ?? nominees[0] ?? null;
  const message = ballotMessage(category, show, ballot, viewerVoteNotice(show, viewer, true));
  const index = doc.categories.findIndex((c) => c.id === category.id);
  const stageStyle = {
    ...awardThemeStyle(show.theme),
    ...categoryAccentStyle(category.color, index, awardStageIsLight(show.theme)),
  };
  const nextOpen = nextOpenCategoryId(doc, viewer, category.id);

  const markOf = (n: AwardNominee): PortraitMark =>
    category.revealed && n.isWinner ? 'winner' : n.id === votedId ? 'yours' : null;

  const showResults = category.revealed && nominees.length > 0;
  // The ballot fills the screen (the cards grow with it); results scroll, so they keep their natural height.
  const page = useRef<HTMLDivElement>(null);
  const fillHeight = usePageScrollHeight(page, !category.revealed && nominees.length > 0);

  const openCategory = (id: number) => navigate(awardsRoutes.category(show.slug, id), { replace: true });

  const footer =
    viewerFailed && show.votingOpen && isFanVoteCategory(category) && !category.revealed ? (
      <StickyActionBar className="flex items-center gap-3">
        <p role="alert" className="text-body-sm text-ink min-w-0 flex-1 font-semibold">
          Couldn&apos;t load your ballot
        </p>
        <Button onClick={onRetryViewer} loading={viewerRetrying}>
          Try Again
        </Button>
      </StickyActionBar>
    ) : ballot.kind === 'open' && active ? (
      <StickyActionBar>
        <Button block size="lg" onClick={() => ask(category, active)}>
          <span className="truncate">Vote for {active.displayName}</span>
        </Button>
      </StickyActionBar>
    ) : ballot.kind === 'voted' && !category.revealed ? (
      <StickyActionBar className="flex items-center gap-3">
        <YourPick nominee={nominees.find((n) => n.id === votedId) ?? null} />
        {nextOpen != null ? (
          <Button onClick={() => openCategory(nextOpen)}>Next Category</Button>
        ) : (
          <Button variant="secondary" asChild>
            <Link to={awardsRoutes.show(show.slug)}>All Categories</Link>
          </Button>
        )}
      </StickyActionBar>
    ) : undefined;

  return (
    <DockScreen
      title="Fan Awards"
      subtitle={show.name}
      onBack={onBack}
      footer={footer}
      action={
        <IconButton
          label="Share Category"
          variant="ghost"
          size="sm"
          onClick={() => setShare(categorySharePayload(show, category))}
        >
          <ShareIcon size="sm" />
        </IconButton>
      }
    >
      <div ref={page} style={{ ...stageStyle, minHeight: fillHeight ?? undefined }} className="flex flex-col">
        <AwardStage
          theme={show.theme}
          artworkUrl={stageArtworkFor(show, category)}
          beams
          className="flex flex-1 flex-col gap-3 pb-5"
        >
          <CategoryRail doc={doc} viewer={viewer} currentId={category.id} />

          <CategoryBoard category={category} show={show} />

          {nominees.length === 0 ? (
            <p className="type-meta text-muted px-4">Nominees will be announced soon.</p>
          ) : category.revealed ? (
            // Results replace the ballot: the winner here, the ranked list below the stage.
            <WinnerPodium category={category} />
          ) : active ? (
            <NomineeSpotlight
              label={`${category.title} Nominees`}
              nominees={nominees}
              activeId={active.id}
              onActiveChange={setActiveId}
              markOf={markOf}
              onShare={(n) => setShare(nomineeSharePayload(show, category, n, { pick: n.id === votedId }))}
            />
          ) : null}

          {message ? <BallotNote message={message} sealed={!show.votingOpen && show.status !== 'published'} /> : null}
          <AwardSheen />
        </AwardStage>

        {/* Only when there is something below the stage, so a filled stage meets the footer. */}
        {showResults || category.sponsors.length > 0 ? (
          <div className="flex flex-col gap-5 px-4 pt-5 pb-6">
            {showResults ? (
              <section>
                <SectionHeading>{isFanVoteCategory(category) ? 'Full Results' : 'Nominees'}</SectionHeading>
                <CategoryResults category={category} votedNomineeId={votedId} />
              </section>
            ) : null}
            {category.sponsors.length > 0 ? (
              <section>
                <SectionHeading>Presented By</SectionHeading>
                <SponsorLogos sponsors={category.sponsors} />
              </section>
            ) : null}
          </div>
        ) : null}
      </div>

      <AwardVoteSheet
        step={step}
        theme={show.theme}
        stageStyle={stageStyle}
        remaining={openCategoryIds(doc, viewer).length}
        onConfirm={() => void confirm()}
        onClose={dismiss}
        onNext={() => {
          dismiss();
          if (nextOpen != null) openCategory(nextOpen);
        }}
        onShare={() => {
          if (!step) return;
          dismiss();
          setShare(nomineeSharePayload(show, step.category, step.nominee, { pick: true }));
        }}
      />
      <AwardShareSheet payload={share} theme={show.theme} stageStyle={stageStyle} onClose={() => setShare(null)} />
    </DockScreen>
  );
}

/** Height of the page scroller this element sits in (tracks rotation and resizes); null when `on` is false. */
function usePageScrollHeight(ref: RefObject<HTMLElement | null>, on: boolean): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const scroller = on ? ref.current?.closest<HTMLElement>('[data-page-scroll]') : null;
    if (!scroller) {
      setHeight(null);
      return;
    }
    const measure = () => setHeight(scroller.clientHeight || null);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [ref, on]);
  return height;
}

function YourPick({ nominee }: { nominee: AwardNominee | null }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      <span className="relative shrink-0">
        <Avatar src={nominee?.avatarUrl ?? undefined} name={nominee?.displayName ?? 'Your Vote'} size="md" />
        <span className="bg-brand ring-surface absolute -right-0.5 -bottom-0.5 grid h-4 w-4 place-items-center rounded-full text-white ring-2">
          <CheckIcon size="4xs" />
        </span>
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="type-meta text-muted">Your Vote</span>
        <span className="text-body-sm text-ink truncate font-bold">{nominee?.displayName ?? 'Recorded'}</span>
      </span>
    </span>
  );
}

/** Foot of the stage: where the viewer stands or why they can't vote. A lock once voting has closed. */
function BallotNote({ message, sealed }: { message: string; sealed: boolean }) {
  const Icon = sealed ? LockIcon : InfoIcon;
  return (
    <p className="type-meta text-body mx-auto flex max-w-md items-start gap-2 px-4">
      <Icon size="2xs" className="text-award-gold-text mt-0.5 shrink-0" />
      {message}
    </p>
  );
}

/** Category switcher — a check marks categories you voted in; the current one is filled. Replaces history, so Back returns to the lobby. */
function CategoryRail({
  doc,
  viewer,
  currentId,
}: {
  doc: AwardShowDocument;
  viewer: AwardViewer | null;
  currentId: number;
}) {
  const rail = useRef<HTMLElement>(null);

  // Bring the current category into view (it may be off-screen on a deep link or after "Next Category").
  useLayoutEffect(() => {
    const el = rail.current;
    const chip = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && chip) el.scrollLeft = chip.offsetLeft - (el.clientWidth - chip.clientWidth) / 2;
  }, [currentId]);

  if (doc.categories.length < 2) return <span className="h-1" aria-hidden />;
  return (
    <nav
      ref={rail}
      aria-label="Categories"
      // `relative` makes the rail the chips' offsetParent, so the scroll maths above is rail-local.
      className="no-scrollbar relative flex gap-2 overflow-x-auto px-4 pt-3 pb-0.5"
    >
      {doc.categories.map((c) => {
        const current = c.id === currentId;
        const voted = categoryBallot(c, doc.show, viewer).kind === 'voted';
        return (
          <Link
            key={c.id}
            to={awardsRoutes.category(doc.show.slug, c.id)}
            replace
            aria-current={current ? 'page' : undefined}
            className={cn(
              chipVariants({ size: 'md' }),
              'gap-1.5 whitespace-nowrap',
              current ? 'bg-ink text-surface hover:text-surface border-transparent' : 'bg-surface-raised/70 text-ink'
            )}
          >
            {voted ? <CheckIcon size="4xs" className={current ? 'text-brand' : 'text-positive'} /> : null}
            {c.title}
          </Link>
        );
      })}
    </nav>
  );
}
