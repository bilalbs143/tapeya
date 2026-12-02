import { Chip, ChipRow } from '@/shared/ui/Chip';

import type { ShopCategory } from '../model/schemas';

type CategoryChipsProps = {
  categories?: ShopCategory[] | undefined;
  value?: number | null | undefined;
  onChange?: ((categoryId: number | null) => void) | undefined;
  className?: string | undefined;
};

/** Category filter — the kit `Chip` strip (same as Scorecard / tournament filters). */
export function CategoryChips({ categories = [], value = null, onChange, className }: CategoryChipsProps) {
  if (!categories.length) return null;

  return (
    <ChipRow className={className} role="tablist" aria-label="Categories">
      <Chip
        size="sm"
        role="tab"
        aria-selected={value == null}
        selected={value == null}
        onClick={() => onChange?.(null)}
      >
        All
      </Chip>
      {categories.map((c) => {
        const active = value === c.id;
        return (
          <Chip
            key={c.id}
            size="sm"
            role="tab"
            aria-selected={active}
            selected={active}
            onClick={() => onChange?.(c.id)}
          >
            {c.name}
          </Chip>
        );
      })}
    </ChipRow>
  );
}
