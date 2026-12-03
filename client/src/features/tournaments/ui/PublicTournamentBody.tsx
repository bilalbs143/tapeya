import { Link } from 'react-router-dom';

import { interestRoutes } from '@/features/interest';

import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { ShareIcon, ThumbsDownIcon, ThumbsUpIcon } from '@/shared/ui/icons';
import { TabsContent, TabsList, TabsTrigger } from '@/shared/ui/Tabs';

import { PUBLIC_TOURNAMENT_TABS } from '../lib/publicTournament';
import type { Tournament } from '../model/schemas';
import { tournamentRoutes } from '../tournamentPaths';
import { PublicTournamentLiveTab } from './PublicTournamentLiveTab';
import { PublicTournamentStatsTab } from './PublicTournamentStatsTab';
import { PublicTournamentTableTab } from './PublicTournamentTableTab';
import { TournamentFixturesPanel } from './TournamentFixturesPanel';
import { TournamentSquadsPanel, TournamentTeamsPanel } from './TournamentTeamsPanel';
import type { usePublicTournament } from './usePublicTournament';

type PublicTournamentBodyProps = {
  tournament: Tournament;
};

type PublicTournamentFlowProps = PublicTournamentBodyProps & {
  flow: ReturnType<typeof usePublicTournament>;
};

function ReactionPill({
  on,
  onClick,
  label,
  kind,
  tone,
  disabled,
  ariaLabel,
}: {
  on: boolean;
  onClick: () => void;
  label: number;
  kind: 'like' | 'dislike';
  tone?: 'positive';
  disabled?: boolean;
  ariaLabel: string;
}) {
  const ThumbIcon = kind === 'like' ? ThumbsUpIcon : ThumbsDownIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={on}
      className={cn(
        'border-border-subtle bg-surface inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-2xs font-semibold tabular-nums transition-colors disabled:opacity-60',
        on && tone === 'positive' ? 'text-positive-2' : on ? 'text-ink' : 'text-body'
      )}
    >
      <ThumbIcon size="xs" className={on && tone === 'positive' ? 'text-positive-2' : 'text-current'} filled={on} />
      {label}
    </button>
  );
}

/** Cover → meta → tabs. ScreenBar owns back + share; cover is flush under the bar. */
export function PublicTournamentHeader({ tournament, flow }: PublicTournamentFlowProps) {
  const {
    likes,
    dislikes,
    shares,
    myReaction,
    reacting,
    handleLike,
    handleDislike,
    handleShare,
    counts,
    interestSlug,
  } = flow;

  return (
    <>
      <div className="relative h-[196px] shrink-0 overflow-hidden bg-[repeating-linear-gradient(135deg,var(--c-surface-raised),var(--c-surface-raised)_8px,var(--c-page)_8px,var(--c-page)_16px)]">
        {tournament.coverImage ? (
          <img src={tournament.coverImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span aria-hidden className="type-stat text-dim/60 absolute inset-0 grid place-items-center text-display">
            {tournament.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 3)
              .map((w) => w[0]?.toUpperCase())
              .join('')}
          </span>
        )}
        <div className="from-page pointer-events-none absolute inset-x-0 bottom-0 h-[90px] bg-linear-to-t to-transparent" />
      </div>

      <div className="flex flex-col gap-2.5 px-4 pt-3.5 pb-3">
        {counts ? <p className="type-meta text-dim">{counts}</p> : null}
        {tournament.champion ? (
          <p className="text-positive-2 text-2xs font-bold">Champions · {tournament.champion}</p>
        ) : null}

        {interestSlug ? (
          <Button asChild variant="primary" size="lg" block>
            <Link to={interestRoutes.form(interestSlug)}>I&apos;m Interested</Link>
          </Button>
        ) : null}

        {tournament.canManage ? (
          <Button asChild variant="secondary" size="sm" block>
            <Link to={tournamentRoutes.manage(tournament.id)}>Open Workspace</Link>
          </Button>
        ) : null}

        <div className="flex items-center gap-2">
          <ReactionPill
            on={myReaction === 'like'}
            tone="positive"
            disabled={reacting}
            onClick={() => void handleLike()}
            label={likes}
            ariaLabel={`Like. ${likes} likes`}
            kind="like"
          />
          <ReactionPill
            on={myReaction === 'dislike'}
            disabled={reacting}
            onClick={() => void handleDislike()}
            label={dislikes}
            ariaLabel={`Dislike. ${dislikes} dislikes`}
            kind="dislike"
          />
          <button
            type="button"
            onClick={() => void handleShare()}
            disabled={reacting}
            className="border-border-subtle bg-surface text-body ml-auto inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-2xs font-semibold tabular-nums transition-colors disabled:opacity-60"
          >
            <ShareIcon size="xs" />
            Share{shares > 0 ? ` · ${shares}` : ''}
          </button>
        </div>
      </div>

      <TabsList>
        {PUBLIC_TOURNAMENT_TABS.map(({ value, label }) => (
          <TabsTrigger key={value} value={value}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </>
  );
}

/** Tab panels — ancestor owns Tabs + PageDock. */
export function PublicTournamentBody({ tournament, flow }: PublicTournamentFlowProps) {
  const { teamParam, setTab } = flow;

  return (
    <div className="pb-6">
      <TabsContent value="live" className="mt-0 px-4 pt-3.5">
        <PublicTournamentLiveTab tournamentId={tournament.id} />
      </TabsContent>
      <TabsContent value="schedule" className="mt-0 px-4 pt-3.5">
        <TournamentFixturesPanel tournamentId={tournament.id} groupCount={tournament.groupCount} />
      </TabsContent>
      <TabsContent value="table" className="mt-0 px-4 pt-3.5">
        <PublicTournamentTableTab tournamentId={tournament.id} />
      </TabsContent>
      <TabsContent value="teams" className="mt-0 px-4 pt-3.5">
        <TournamentTeamsPanel tournamentId={tournament.id} onOpenSquad={(teamId) => setTab('squads', teamId)} />
      </TabsContent>
      <TabsContent value="squads" className="mt-0 px-4 pt-3.5">
        <TournamentSquadsPanel
          tournamentId={tournament.id}
          teamParam={teamParam}
          onSelect={(teamId) => setTab('squads', teamId)}
        />
      </TabsContent>
      <TabsContent value="stats" className="mt-0 px-4 pt-3.5">
        <PublicTournamentStatsTab tournamentId={tournament.id} />
      </TabsContent>
    </div>
  );
}
