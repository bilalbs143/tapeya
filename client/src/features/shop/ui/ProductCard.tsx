import { Link } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';
import { MediaFrame } from '@/shared/ui/media';
import { Skeleton } from '@/shared/ui/states';

import { shopPaths } from '../lib/shopPaths';
import type { ShopProduct } from '../model/schemas';

type ProductCardProps = {
  product: ShopProduct;
  className?: string | undefined;
  showFeatured?: boolean | undefined;
};

export function ProductCard({ product, className, showFeatured = true }: ProductCardProps) {
  const off = product.discountPercent;
  const showFeaturedBadge = showFeatured && product.isFeatured;
  const thumb = product.imageUrls[0];

  return (
    <Link
      to={shopPaths.product(product)}
      className={cn(
        'border-border-subtle bg-surface focus-visible:outline-brand group flex flex-col overflow-hidden rounded-card border hover:border-border focus-visible:outline-2',
        className
      )}
    >
      <MediaFrame kind="shopProduct" src={thumb} alt="" fit="contain" rounded="none" className="bg-surface-raised">
        {showFeaturedBadge || off ? (
          <span className="absolute top-2 left-2 z-10 flex flex-col items-start gap-1">
            {showFeaturedBadge ? (
              <span className="bg-brand inline-flex h-5 items-center rounded-full px-2 text-4xs font-bold text-white">
                Featured
              </span>
            ) : null}
            {off ? (
              <span className="bg-danger type-stat inline-flex h-5 items-center rounded-full px-2 text-4xs text-white">
                −{off}%
              </span>
            ) : null}
          </span>
        ) : null}

        {product.outOfStock ? (
          <span className="bg-veil-scrim absolute inset-0 z-10 grid place-items-center">
            <span className="type-overline text-white">Out of Stock</span>
          </span>
        ) : null}
      </MediaFrame>

      <span className="flex flex-1 flex-col gap-1.5 p-3">
        <span className="line-clamp-2 text-body-sm leading-snug font-semibold text-ink">{product.name}</span>
        <span className="type-meta text-muted truncate">Sold by {product.vendor?.storeName ?? 'Store'}</span>
        <span className="mt-auto flex flex-wrap items-baseline gap-x-1.5 pt-1">
          <span className="type-stat text-body-lg whitespace-nowrap text-ink">{product.priceLabel}</span>
          {product.compareAtLabel ? (
            <span className="type-stat text-dim text-2xs font-medium whitespace-nowrap line-through">
              {product.compareAtLabel}
            </span>
          ) : null}
        </span>
      </span>
    </Link>
  );
}

export function ProductCardSkeleton({ className }: { className?: string | undefined }) {
  return (
    <div className={cn('border-border-subtle bg-surface overflow-hidden rounded-card border', className)} aria-hidden>
      <Skeleton className="aspect-shop-product w-full rounded-none" />
      <div className="flex flex-col gap-2 p-3">
        <Skeleton className="h-3 w-[85%]" />
        <Skeleton className="h-2.5 w-[55%]" />
        <Skeleton className="mt-1 h-3.5 w-[40%]" />
      </div>
    </div>
  );
}
