import { Link } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';
import { HScroll } from '@/shared/ui/HScroll';

import { shopPaths } from '../lib/shopPaths';
import type { ShopBrand } from '../model/schemas';

type BrandRailProps = {
  brands?: ShopBrand[] | undefined;
  className?: string | undefined;
  /** Parent already full-bleed — default cancels a `px-4` gutter. */
  bleed?: boolean | undefined;
};

export function BrandRail({ brands = [], className, bleed = true }: BrandRailProps) {
  if (!brands.length) return null;

  return (
    <HScroll bleed={bleed} className={cn('gap-2', className)}>
      {brands.map((b) => {
        const to = b.slug ? shopPaths.brand(b.slug) : shopPaths.home();
        return (
          <Link
            key={b.id}
            to={to}
            className="border-border-subtle bg-surface hover:border-border focus-visible:outline-brand flex h-11 shrink-0 items-center gap-2 rounded-field border pr-3.5 pl-1.5 transition-colors duration-120 focus-visible:outline-2"
          >
            {b.logoUrl ? (
              <img src={b.logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-nest object-cover" />
            ) : (
              <span className="bg-surface-raised text-muted grid h-8 w-8 shrink-0 place-items-center rounded-nest text-2xs font-bold">
                {b.name.slice(0, 1)}
              </span>
            )}
            <span className="text-body-sm font-semibold whitespace-nowrap text-ink">{b.name}</span>
          </Link>
        );
      })}
    </HScroll>
  );
}
