import { cn } from '@/shared/lib/cn';
import { TrophyIcon } from '@/shared/ui/icons';

/** One laurel branch: leaves in pairs up the left side of a 100×100 box. The right side is its mirror. */
const LEAVES = Array.from({ length: 8 }, (_, i) => {
  const angle = ((104 + i * 17) * Math.PI) / 180;
  const at = (radius: number) => ({ x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle) });
  const turn = 104 + i * 17 + 90;
  return [
    { ...at(45), turn: turn - 28, size: 7.5 - i * 0.35 },
    { ...at(37), turn: turn + 28, size: 6.5 - i * 0.35 },
  ];
}).flat();

/** Trophy in a gold laurel wreath: the winners are known. Decorative. */
export function AwardLaurel({ className }: { className?: string }) {
  const branch = (
    <>
      <path d="M40 90A41 41 0 0 1 22 20" fill="none" className="stroke-award-gold-deep" strokeWidth="1.5" />
      {LEAVES.map((leaf, i) => (
        <ellipse
          key={i}
          cx={leaf.x}
          cy={leaf.y}
          rx={leaf.size}
          ry={leaf.size * 0.42}
          transform={`rotate(${leaf.turn} ${leaf.x} ${leaf.y})`}
          className="fill-award-gold"
        />
      ))}
    </>
  );
  return (
    <span aria-hidden className={cn('relative grid aspect-square shrink-0 place-items-center', className)}>
      <span className="bg-award-glow absolute -inset-4 opacity-50 [--award-glow:var(--c-award-gold)]" />
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full overflow-visible">
        {branch}
        <g transform="matrix(-1 0 0 1 100 0)">{branch}</g>
      </svg>
      <TrophyIcon size="lg" className="text-award-gold relative h-9 w-9" />
    </span>
  );
}

/** Sealed envelope: voting is over, the names are inside. Decorative. */
export function AwardEnvelope({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn('relative block shrink-0 -rotate-6', className)}>
      <span className="bg-award-glow absolute -inset-5 opacity-50 [--award-glow:var(--c-award-gold)]" />
      <svg viewBox="0 0 100 70" className="relative block w-full overflow-visible">
        <rect x="1" y="1" width="98" height="68" rx="5" className="fill-award-gold" />
        <path d="M3 67 40 34M97 67 60 34" className="stroke-award-gold-deep" strokeWidth="1.5" />
        <path
          d="M2 4 46 40a6 6 0 0 0 8 0L98 4"
          className="fill-award-gold stroke-award-gold-deep"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <circle cx="50" cy="41" r="11" className="fill-award-accent stroke-white/40" strokeWidth="1.5" />
        <path d="m50 34.5 2 4.1 4.5.6-3.3 3.2.8 4.5-4-2.1-4 2.1.8-4.5-3.3-3.2 4.5-.6Z" className="fill-white/90" />
      </svg>
    </span>
  );
}
