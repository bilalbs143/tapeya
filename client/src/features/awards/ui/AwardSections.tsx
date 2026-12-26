import { resolveAwardSection } from './sections/registry';
import type { AwardSectionContext } from './sections/types';

/**
 * Renders `doc.sections` in server order. Types this app doesn't know are dropped first, so sections
 * that look at their neighbours see the page as the viewer does.
 */
export function AwardSections({ context }: { context: AwardSectionContext }) {
  const sections = context.doc.sections.filter((section) => resolveAwardSection(section.type) != null);
  const known = { ...context, doc: { ...context.doc, sections } };
  return sections.map((section, index) => {
    const Section = resolveAwardSection(section.type);
    return Section ? <Section key={`${section.id}-${index}`} section={section} context={known} /> : null;
  });
}
