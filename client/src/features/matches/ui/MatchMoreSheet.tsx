import { useNavigate } from 'react-router-dom';

import { BaseDialog, DialogBody, DialogDescription, DialogHeader, DialogTitle } from '@/shared/dialogs/BaseDialog';
import { cn } from '@/shared/lib/cn';
import { BarChartIcon, BroadcastIcon, InfoIcon, ListIcon, SettingsIcon } from '@/shared/ui/icons';
import { ListGroup, ListRow } from '@/shared/ui/ListRow';

import { matchRoutes } from '../routes';

export type MoreTabId = 'partnership' | 'stats' | 'info';

const TABS: Array<{ id: MoreTabId; title: string; hint: string; icon: MoreIconName }> = [
  { id: 'partnership', title: 'Partnership', hint: 'Every stand, both innings', icon: 'list' },
  { id: 'stats', title: 'Stats', hint: 'Run worm, wagon wheel, player numbers', icon: 'chart' },
  { id: 'info', title: 'Info', hint: 'Toss, venue, overs, match id', icon: 'info' },
];

type MatchMoreSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  matchId: number;
  /** Operator rows (settings) — hidden for view-only. */
  canOperate?: boolean | undefined;
  onSelectTab: (id: MoreTabId) => void;
};

type MoreIconName = 'list' | 'chart' | 'info' | 'settings' | 'broadcast';

/** (settings + broadcast graphics). */

export function MatchMoreSheet({ open, onOpenChange, matchId, canOperate = false, onSelectTab }: MatchMoreSheetProps) {
  const navigate = useNavigate();

  return (
    <BaseDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>This Match</DialogTitle>
        <DialogDescription>Partnerships, stats and match details</DialogDescription>
      </DialogHeader>

      <DialogBody>
        <ListGroup>
          {TABS.map((t) => (
            <MoreRow
              key={t.id}
              title={t.title}
              hint={t.hint}
              tone="brand"
              icon={t.icon}
              onClick={() => {
                onSelectTab(t.id);
                onOpenChange(false);
              }}
            />
          ))}
        </ListGroup>

        {canOperate ? (
          <div className="mt-5">
            <p className="type-overline text-dim mb-2">Operator</p>
            <ListGroup>
              <MoreRow
                title="Broadcast Graphics"
                hint="Overlay feed for the stream"
                tone="positive"
                icon="broadcast"
                onClick={() => {
                  onOpenChange(false);
                  navigate(matchRoutes.graphics(matchId));
                }}
              />
              <MoreRow
                title="Match Settings"
                hint="Wagon wheel, umpires, scorers, commentators"
                tone="muted"
                icon="settings"
                onClick={() => {
                  onOpenChange(false);
                  navigate(matchRoutes.settings(matchId));
                }}
              />
            </ListGroup>
          </div>
        ) : null}
      </DialogBody>
    </BaseDialog>
  );
}

function MoreRow({
  title,
  hint,
  tone,
  icon,
  onClick,
}: {
  title: string;
  hint: string;
  tone: 'brand' | 'muted' | 'positive';
  icon: MoreIconName;
  onClick: () => void;
}) {
  const chip =
    tone === 'positive'
      ? 'bg-positive/16 text-positive'
      : tone === 'muted'
        ? 'bg-page-deep text-muted'
        : 'bg-brand/12 text-brand-text';

  return (
    <ListRow
      onClick={onClick}
      chevron
      leading={
        <span className={cn('grid h-9 w-9 place-items-center rounded-icon', chip)}>
          <MoreIcon name={icon} />
        </span>
      }
      title={title}
      subtitle={hint}
    />
  );
}

function MoreIcon({ name }: { name: MoreIconName }) {
  if (name === 'list') return <ListIcon size="sm" />;
  if (name === 'chart') return <BarChartIcon size="sm" />;
  if (name === 'info') return <InfoIcon size="sm" />;
  if (name === 'broadcast') return <BroadcastIcon size="sm" />;
  return <SettingsIcon size="sm" />;
}
