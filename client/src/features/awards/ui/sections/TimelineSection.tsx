import { SectionHeading } from '@/shared/layout';

import { AwardDates } from '../AwardDates';
import { type AwardSectionProps, datesInHero, sectionTitle } from './types';

/** The show's dates. Right after the hero they are part of its poster; moved elsewhere they get their own card. */
export function TimelineSection({ section, context }: AwardSectionProps) {
  const { show, sections } = context.doc;
  if (datesInHero(sections)) return null;
  const title = sectionTitle(section, 'Key Dates');
  return (
    <section className="px-4">
      <SectionHeading>{title}</SectionHeading>
      <AwardDates show={show} label={title} className="border-border-subtle bg-surface rounded-card border p-3" />
    </section>
  );
}
