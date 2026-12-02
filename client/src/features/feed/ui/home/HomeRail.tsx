import { Link } from 'react-router-dom';

import type { HomeNextMatch, HomeProduct } from '@/features/feed/model/homeSchemas';
import { shopPaths } from '@/features/shop';

import { APP_PATHS } from '@/shared/config/paths';
import { SectionLabel } from '@/shared/layout';
import { Button } from '@/shared/ui/Button';
import { Card } from '@/shared/ui/Card';
import { toast } from '@/shared/ui/toast';

type HomeRailProps = {
  nextMatch?: HomeNextMatch | null | undefined;
  products?: HomeProduct[] | undefined;
  /** tab–desk: next match only (rail folded into the feed column). */
  compact?: boolean | undefined;
};

/** Desk rail cards — next match and/or “Gear near you” shop picks. */
export function HomeRail({ nextMatch, products = [], compact = false }: HomeRailProps) {
  const hasContent = Boolean(nextMatch) || (!compact && products.length > 0);
  if (!hasContent && compact) return null;

  return (
    <>
      {nextMatch ? (
        <Card className="rounded-card p-3.5">
          <p className="type-overline text-dim">Your next match</p>
          <p className="mt-2.5 text-body-sm font-bold text-ink">vs {nextMatch.opponent.name}</p>
          <p className="type-overline text-dim mt-1">
            {nextMatch.date} · {nextMatch.time} · {nextMatch.venue}
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              className="flex-1 leading-normal"
              onClick={() => toast({ title: 'Squad Confirmation Is Coming Soon', tone: 'info' })}
            >
              Confirm XI
            </Button>
            <Button size="sm" variant="secondary" className="px-3.5 leading-normal" asChild>
              <Link to={APP_PATHS.matches}>Details</Link>
            </Button>
          </div>
        </Card>
      ) : null}

      {!compact && products.length ? (
        <Card className="rounded-card p-3.5">
          <SectionLabel
            action={
              <Link to={APP_PATHS.shop} className="text-brand-text text-2xs font-semibold">
                Shop
              </Link>
            }
          >
            Gear near you
          </SectionLabel>
          <div className="mt-1 flex flex-col gap-3">
            {products.slice(0, 2).map((p) => (
              <Link
                key={p.id}
                to={shopPaths.product({ slug: p.slug, vendorSlug: p.vendorSlug })}
                className="flex gap-2.5"
              >
                <span className="bg-page block h-14 w-14 shrink-0 overflow-hidden rounded-field">
                  {p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-2xs leading-normal font-bold text-ink">{p.name}</span>
                  <span className="type-meta text-dim mt-0.5 block">{p.vendor || p.brand || 'Nearby'}</span>
                  <span className="font-mono text-body mt-1 block text-2xs leading-normal font-bold">{p.price}</span>
                </span>
              </Link>
            ))}
          </div>
        </Card>
      ) : null}
    </>
  );
}
