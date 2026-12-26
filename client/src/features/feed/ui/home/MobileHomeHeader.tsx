import { Link } from 'react-router-dom';

import { useAwardsEntryPath } from '@/features/awards';
import { HOME_EXPLORE_TILES } from '@/features/feed/lib/homeExploreTiles';
import type { HomeHeroSlide, HomeLiveMatch, HomeStream } from '@/features/feed/model/homeSchemas';
import { liveRoutes } from '@/features/live';

import { APP_PATHS } from '@/shared/config/paths';
import { SectionHeading, SectionMore } from '@/shared/layout';
import { useTabLayout } from '@/shared/layout/useTabLayout';
import { cn } from '@/shared/lib/cn';
import { BallChip } from '@/shared/ui/BallChip';
import { HScroll } from '@/shared/ui/HScroll';
import { LiveBadge } from '@/shared/ui/LiveBadge';

import { HomeHeroCarousel } from './HomeHeroCarousel';

type MobileHomeHeaderProps = {
  matches?: HomeLiveMatch[] | undefined;
  streaming?: HomeStream[] | undefined;
  slides?: HomeHeroSlide[] | undefined;
  slidesLoading?: boolean | undefined;
};

/** Mobile home chrome — hero, explore tiles, live scores, live now. */
export function MobileHomeHeader({
  matches = [],
  streaming = [],
  slides = [],
  slidesLoading = false,
}: MobileHomeHeaderProps) {
  // Hidden on desk (`tab:hidden`), so nothing to look up there.
  const awardsPath = useAwardsEntryPath({ skip: useTabLayout() });
  const liveCount = matches.length;
  const showHero = slidesLoading || slides.length > 0;

  return (
    <div className="bg-surface flex flex-col tab:hidden">
      {showHero ? (
        <div className="pt-1.5 pb-1">
          <HomeHeroCarousel slides={slides} loading={slidesLoading} />
        </div>
      ) : null}

      {/* Quick links: four equal columns, so they fit with no scroll even on 320px phones (~70px each). */}
      <nav aria-label="Quick Links" className="grid grid-cols-4 gap-1 px-3 pt-4 pb-5">
        {HOME_EXPLORE_TILES.map((item) => (
          <Link
            key={item.label}
            to={item.href === APP_PATHS.awards ? awardsPath : item.href}
            aria-label={item.name}
            className="flex min-w-0 flex-col items-center"
          >
            <span className="border-border-subtle grid size-13 place-items-center rounded-card border">
              <item.icon size="md" className="text-body" />
            </span>
            <span className="text-ink mt-2 text-3xs leading-tight font-semibold whitespace-nowrap">{item.label}</span>
          </Link>
        ))}
      </nav>

      {matches.length ? (
        <div className="pb-4">
          <SectionHeading className="px-4" action={<SectionMore to={APP_PATHS.matches} />}>
            <span className="relative mr-2 inline-grid h-2.5 w-2.5 place-items-center align-middle" aria-hidden>
              <span className="bg-danger absolute inset-0 rounded-full opacity-75" />
              <span className="bg-danger-text relative h-1.5 w-1.5 rounded-full" />
            </span>
            Live Score · {liveCount}
          </SectionHeading>
          <HScroll bleed={false} className="gap-2.5">
            {matches.map((m) => (
              <LiveScoreCard key={m.id} match={m} />
            ))}
          </HScroll>
        </div>
      ) : null}

      {streaming.length ? (
        <div className="pb-4">
          <SectionHeading className="px-4" action={<SectionMore to={APP_PATHS.live} />}>
            <span className="bg-danger-text mr-2 inline-block h-1.5 w-1.5 rounded-full align-middle" aria-hidden />
            Live Now
          </SectionHeading>
          <HScroll bleed={false} className="gap-2.5">
            {streaming.map((s) => (
              <LiveNowCard key={s.id} stream={s} />
            ))}
          </HScroll>
        </div>
      ) : null}
    </div>
  );
}

function LiveScoreCard({ match }: { match: HomeLiveMatch }) {
  const homeActive = match.batting === 'home';
  const awayActive = match.batting === 'away';
  const chaseNeed = match.chase ? Math.max(0, match.chase.target - match.chase.runs) : null;
  const progress = match.chase ? Math.min(100, Math.round((match.chase.runs / match.chase.target) * 100)) : null;

  return (
    <Link
      to={APP_PATHS.matches}
      className="border-border-subtle bg-surface w-64 shrink-0 rounded-card border px-3.5 py-3.5"
    >
      <div className="mb-2.5 flex items-center justify-between">
        <span className="type-overline text-navy-text">
          {match.label || `${match.format ?? 'Live'} · ${match.venue ?? ''}`}
        </span>
        <LiveBadge />
      </div>

      <ScoreLine name={match.home.name} score={match.homeScore} overs={match.homeOvers} active={homeActive} />
      <ScoreLine
        name={match.away.name}
        score={match.awayScore ?? (awayActive ? match.score : null)}
        overs={match.awayOvers ?? (awayActive ? match.overs : null)}
        active={awayActive}
        yetToBat={!awayActive && !match.awayScore}
        className="mb-3"
      />

      {match.chase ? (
        <>
          <div className="mb-1.5 flex items-baseline justify-between">
            <span className="type-overline text-dim">Chase</span>
            <span className="text-positive-2 text-2xs font-semibold">
              {chaseNeed} off {match.chase.ballsLeft}{' '}
              {match.chase.rrr ? <span className="text-muted font-normal">· RRR {match.chase.rrr}</span> : null}
            </span>
          </div>
          <div className="border-border-subtle bg-page-deep h-1.5 overflow-hidden rounded-full border">
            <div className="bg-positive h-full" style={progress != null ? { width: `${progress}%` } : undefined} />
          </div>
        </>
      ) : (
        <p className="text-dim text-2xs font-semibold">
          1st innings
          {match.ballsLeftLabel || match.rr ? (
            <span> · {match.ballsLeftLabel || (match.rr ? `CRR ${match.rr}` : null)}</span>
          ) : null}
        </p>
      )}

      {match.over.length ? (
        <div className="mt-2.5 flex items-center gap-1.5">
          <span className="type-overline text-dim">OV {match.overNum}</span>
          <span className="flex gap-1">
            {match.over.slice(0, 6).map((b, i) => (
              <BallChip key={`${match.id}-${i}`} value={b} className="h-5 w-5 text-4xs leading-normal" />
            ))}
          </span>
        </div>
      ) : null}
    </Link>
  );
}

function ScoreLine({
  name,
  score,
  overs,
  active,
  yetToBat,
  className,
}: {
  name: string;
  score: string | null;
  overs: string | null;
  active: boolean;
  yetToBat?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <div className={cn('mb-1 flex items-baseline justify-between gap-2', className)}>
      <span className={cn('truncate text-body-sm', active ? 'font-bold text-ink' : 'text-muted font-semibold')}>
        {name}
      </span>
      <span
        className={cn(
          'font-mono shrink-0',
          active ? 'text-body-lg font-bold text-ink' : 'text-body-sm font-bold text-muted'
        )}
      >
        {yetToBat ? (
          <span className="text-dim text-2xs font-semibold">yet to bat</span>
        ) : (
          <>
            {score}{' '}
            {overs ? (
              <span className={cn('text-3xs font-normal', active ? 'text-muted' : 'text-dim')}>{overs}</span>
            ) : null}
          </>
        )}
      </span>
    </div>
  );
}

function LiveNowCard({ stream }: { stream: HomeStream }) {
  return (
    <Link to={liveRoutes.broadcast(stream.id)} className="w-52 shrink-0" aria-label={stream.title}>
      <div className="bg-brand-deep relative h-32 overflow-hidden rounded-card">
        {stream.cover ? (
          <img
            src={stream.cover}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center px-3 text-center text-2xs font-bold tracking-wide text-white/45 uppercase">
            {stream.creator}
          </span>
        )}
        <LiveBadge variant="media" viewers={stream.viewers} className="absolute top-2 left-2" />
      </div>
    </Link>
  );
}
