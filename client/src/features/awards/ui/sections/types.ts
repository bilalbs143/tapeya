import type { AwardSection, AwardShowDocument, AwardViewer } from '@/features/awards/model/schemas';

/** Everything a section may read — sections are pure views over the show document. */
export type AwardSectionContext = {
  doc: AwardShowDocument;
  /** Null while `/me` loads or if it failed — vote controls stay hidden. */
  viewer: AwardViewer | null;
  /** Set when `/me` failed, so the page can say so instead of silently hiding the vote. */
  onRetryViewer?: (() => void) | undefined;
};

export type AwardSectionProps = {
  section: AwardSection;
  context: AwardSectionContext;
};

/** DOM id of the categories section — the hero CTA scrolls here. */
export const AWARD_CATEGORIES_ANCHOR = 'award-categories';

/** Ops-supplied `props.title` (string) or the default. */
export function sectionTitle(section: AwardSection, fallback: string): string {
  const title = section.props.title;
  return typeof title === 'string' && title.trim() ? title.trim() : fallback;
}

/** The timeline section when it directly follows the hero, which then shows the dates itself. */
export function datesInHero(sections: AwardSection[]): AwardSection | undefined {
  return sections.find((section, i) => section.type === 'timeline' && sections[i - 1]?.type === 'hero');
}
