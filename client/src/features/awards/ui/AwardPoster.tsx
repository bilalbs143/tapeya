import type { ReactNode } from 'react';

import { Badge } from '@/shared/ui/Badge';
import { MediaFrame } from '@/shared/ui/media';

import { awardStatusMeta } from '../lib/awardDisplay';
import type { AwardShow } from '../model/schemas';
import { AwardCountdown } from './AwardCountdown';
import { AwardMedal } from './AwardMedal';
import { AwardSheen, AwardStage, AwardWordmark } from './AwardStage';

type PosterShow = Pick<
  AwardShow,
  'name' | 'coverUrl' | 'theme' | 'status' | 'votingOpen' | 'timeline' | 'resultsVisible'
>;

type Props = {
  show: PosterShow;
  /** `h1` on the show page; `h2` on the hub, where the poster is one item of the page. */
  as: 'h1' | 'h2';
  /** Background art for a show without a cover. */
  artworkUrl?: string | null | undefined;
  /** Shown on the show page; the hub leaves it out. */
  description?: string | null | undefined;
  /** One line of figures under the description. */
  stats?: string | null | undefined;
  /** The one primary button. */
  action?: ReactNode;
  /** Last row of the poster: the show page puts its dates here. */
  footer?: ReactNode;
};

/**
 * A show's poster: cover (or medal and floodlights), status, name, countdown and one button. Shared by
 * the hub and the show page, so opening a show carries the same picture across.
 */
export function AwardPoster({ show, as: Heading, artworkUrl, description, stats, action, footer }: Props) {
  const status = awardStatusMeta(show);
  const cover = show.coverUrl;

  return (
    <AwardStage theme={show.theme} artworkUrl={cover ? null : artworkUrl} beams={!cover}>
      {cover ? (
        <div className="-mb-2">
          <MediaFrame kind="heroBanner" src={cover} alt="" rounded="none" priority className="mask-b-from-55%" />
        </div>
      ) : null}
      <div className="animate-award-rise relative flex flex-col gap-4 px-4 pt-5 pb-7">
        <div className="flex items-start gap-4">
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
            {status ? <Badge variant={status.tone}>{status.label}</Badge> : null}
            <Heading className="text-display font-bold tracking-tight text-[var(--award-title,var(--c-ink))]">
              {show.name}
            </Heading>
            {description ? (
              <p className="text-body-sm text-body font-medium whitespace-pre-line">{description}</p>
            ) : null}
            {stats ? <p className="type-meta text-muted">{stats}</p> : null}
          </div>
          {cover ? null : <AwardMedal size="lg" className="-mt-5" />}
        </div>
        {/* Clock left, button right, one height; on the narrowest phones the button drops below. */}
        <div className="flex flex-wrap items-end justify-between gap-2">
          <AwardCountdown show={show} />
          {action}
        </div>
        {footer}
      </div>
      {cover ? null : <AwardWordmark />}
      <AwardSheen />
    </AwardStage>
  );
}
