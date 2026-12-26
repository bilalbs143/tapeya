import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render as rtlRender, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { awardShowDocumentSchema } from '../model/schemas';
import { AwardSections } from '../ui/AwardSections';
import { resolveAwardSection } from '../ui/sections/registry';
import type { AwardSectionContext } from '../ui/sections/types';
import { awardShowWire } from './handlers';

function contextFor(sections: unknown[]): AwardSectionContext {
  return {
    doc: awardShowDocumentSchema.parse(awardShowWire({ sections })),
    viewer: { canVote: true, reason: null, reasonMessage: null, votes: {} },
  };
}

// Category cards and the hero CTA are router links.
const render = (ui: ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

describe('award section registry', () => {
  it('resolves the five v1 types and nothing else', () => {
    for (const type of ['hero', 'timeline', 'categories', 'sponsors', 'rich_text']) {
      expect(resolveAwardSection(type)).not.toBeNull();
    }
    for (const type of ['countdown_clock', 'constructor', 'toString', '__proto__', '']) {
      expect(resolveAwardSection(type)).toBeNull();
    }
  });

  it('renders known sections in server order and skips unknown types silently', () => {
    const { container } = render(
      <AwardSections
        context={contextFor([
          { id: 'r1', type: 'rich_text', props: { title: 'First Notes', body: 'Hello.' } },
          { id: 'x1', type: 'countdown_clock', props: { title: 'Future Section' } },
          { id: 'x2', type: 'constructor', props: { title: 'Prototype Key' } },
          { id: 's1', type: 'sponsors', props: { title: 'Our Partners' } },
          { id: 'c1', type: 'categories', props: {} },
          { id: 'bad', type: 42 },
          'not-an-object',
          { id: 'r2', type: 'rich_text', props: { title: 'Last Notes', body: 'Bye.' } },
        ])}
      />
    );

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['First Notes', 'Our Partners', 'Categories', 'Last Notes']);
    expect(screen.queryByText('Future Section')).not.toBeInTheDocument();
    expect(screen.queryByText('Prototype Key')).not.toBeInTheDocument();
    expect(container.querySelectorAll(':scope > section')).toHaveLength(4);
  });

  it('renders rich text as plain paragraphs, never as HTML', () => {
    render(
      <AwardSections
        context={contextFor([
          {
            id: 'r1',
            type: 'rich_text',
            props: { title: 'Rules', body: 'Line one\nline two\n\n<b>bold</b><img src=x onerror="alert(1)">' },
          },
        ])}
      />
    );

    const paragraphs = screen.getAllByText(/Line one|<b>bold<\/b>/);
    expect(paragraphs).toHaveLength(2);
    expect(screen.getByText(/<b>bold<\/b>/).textContent).toContain('<img src=x');
    expect(document.querySelector('b')).toBeNull();
    expect(document.querySelector('img')).toBeNull();
  });
});
