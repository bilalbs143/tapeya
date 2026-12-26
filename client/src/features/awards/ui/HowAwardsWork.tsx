import { SectionHeading } from '@/shared/layout';

const STEPS = [
  { title: 'Meet the Nominees', body: 'Each show has categories, and each category has its own line-up of players.' },
  { title: 'Cast Your Vote', body: 'You get one vote per category. Votes are final, so choose well.' },
  { title: 'See Who Won', body: 'Winners are revealed here once voting closes.' },
];

/** Shown before the first ever show, so the page still explains itself. */
export function HowAwardsWork() {
  return (
    <section className="px-4">
      <SectionHeading>How It Works</SectionHeading>
      <ol className="border-border-subtle bg-surface flex flex-col gap-4 rounded-card border p-4">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex items-start gap-3">
            <span
              aria-hidden
              className="bg-award-gold text-media-ink type-stat text-2xs grid h-6 w-6 shrink-0 place-items-center rounded-full"
            >
              {i + 1}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-body-sm text-ink font-bold">{step.title}</span>
              <span className="type-meta text-muted">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
