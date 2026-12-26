import { Link } from 'react-router-dom';

import { awardStats } from '@/features/awards/lib/awardDisplay';
import { nextOpenCategoryId } from '@/features/awards/lib/voteRules';
import type { AwardShowDocument, AwardViewer } from '@/features/awards/model/schemas';
import { awardsRoutes } from '@/features/awards/routes';

import { Button } from '@/shared/ui/Button';
import { ChevronRightIcon } from '@/shared/ui/icons';

import { AwardDates } from '../AwardDates';
import { AwardPoster } from '../AwardPoster';
import { AWARD_CATEGORIES_ANCHOR, type AwardSectionProps, datesInHero, sectionTitle } from './types';

/** `to` opens a category; null scrolls to the lobby. */
type HeroCta = { label: string; to: string | null };

/**
 * While this viewer has a category left to vote in, the button goes straight to it (one tap to a
 * ballot). Otherwise it scrolls to the category lobby — no lobby, no button.
 */
function heroCta(doc: AwardShowDocument, viewer: AwardViewer | null): HeroCta | null {
  if (!doc.sections.some((s) => s.type === 'categories') || doc.categories.length === 0) return null;
  const next = nextOpenCategoryId(doc, viewer);
  if (next != null) {
    const started = viewer != null && Object.keys(viewer.votes).length > 0;
    return { label: started ? 'Continue Voting' : 'Vote Now', to: awardsRoutes.category(doc.show.slug, next) };
  }
  if (doc.categories.some((c) => c.revealed)) return { label: 'See Winners', to: null };
  return { label: 'View Categories', to: null };
}

function scrollToCategories() {
  document.getElementById(AWARD_CATEGORIES_ANCHOR)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

/** The show's poster with this viewer's next step. */
export function HeroSection({ context }: AwardSectionProps) {
  const { doc, viewer } = context;
  const { show } = doc;
  const cta = heroCta(doc, viewer);
  const dates = datesInHero(doc.sections);

  return (
    <AwardPoster
      show={show}
      as="h1"
      artworkUrl={show.stageArtworkUrl}
      description={show.description}
      stats={awardStats(
        doc.categories.length,
        doc.categories.reduce((sum, c) => sum + c.nominees.length, 0)
      )}
      action={
        cta?.to ? (
          <Button asChild className="px-3 xs:px-4">
            <Link to={cta.to}>
              {cta.label}
              <ChevronRightIcon size="xs" />
            </Link>
          </Button>
        ) : cta ? (
          <Button onClick={scrollToCategories} className="px-3 xs:px-4">
            {cta.label}
          </Button>
        ) : null
      }
      footer={dates ? <AwardDates show={show} label={sectionTitle(dates, 'Key Dates')} /> : null}
    />
  );
}
