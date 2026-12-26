import { richTextParagraphs } from '@/features/awards/lib/awardDisplay';

import { SectionHeading } from '@/shared/layout';

import type { AwardSectionProps } from './types';

/** Rules / terms / ops copy — plain text only; never injected as HTML. */
export function RichTextSection({ section }: AwardSectionProps) {
  const title = typeof section.props.title === 'string' ? section.props.title.trim() : '';
  const paragraphs = richTextParagraphs(section.props.body);
  if (!title && paragraphs.length === 0) return null;

  return (
    <section className="px-4">
      {title ? <SectionHeading>{title}</SectionHeading> : null}
      {paragraphs.length > 0 ? (
        <div className="border-border-subtle bg-surface flex flex-col gap-3 rounded-card border p-4">
          {paragraphs.map((p, i) => (
            <p key={i} className="text-body-sm text-body font-medium whitespace-pre-line">
              {p}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
