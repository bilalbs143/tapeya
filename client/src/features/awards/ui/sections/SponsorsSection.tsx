import { SectionHeading } from '@/shared/layout';

import { SponsorLogos } from '../SponsorLogos';
import { type AwardSectionProps, sectionTitle } from './types';

/** Show-level sponsors. Category sponsors render inside their category. */
export function SponsorsSection({ section, context }: AwardSectionProps) {
  const { sponsors } = context.doc;
  if (sponsors.length === 0) return null;

  return (
    <section className="px-4">
      <SectionHeading>{sectionTitle(section, 'Sponsors')}</SectionHeading>
      <SponsorLogos sponsors={sponsors} />
    </section>
  );
}
