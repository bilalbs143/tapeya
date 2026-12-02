import { Link } from 'react-router-dom';

import { cn } from '@/shared/lib/cn';
import { Avatar } from '@/shared/ui/Avatar';
import { Button } from '@/shared/ui/Button';
import { ListGroup, ListRow } from '@/shared/ui/ListRow';
import { ErrorState } from '@/shared/ui/states';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { toast } from '@/shared/ui/toast';

import { shopPaths } from '../lib/shopPaths';
import type { VendorStore } from '../model/vendorSchemas';
import type { useSellerHub } from './useSellerHub';

type SellerHubFlow = ReturnType<typeof useSellerHub>;

type SellerHubBodyProps = {
  flow: SellerHubFlow;
  store: VendorStore;
};

function VendorStatusBanner({
  status,
  statusLabel,
  reason,
}: {
  status: string;
  statusLabel: string;
  reason: string | null;
}) {
  if (status === 'approved') return null;

  if (status === 'pending') {
    return (
      <div className="border-brand/40 bg-brand/10 rounded-card border p-4">
        <p className="text-brand-text text-2xs font-bold tracking-wide uppercase">Pending Approval</p>
        <p className="text-muted mt-1 text-2xs leading-snug">
          Your seller account is under review. You can browse your hub, but products and store settings are read-only
          until approved.
        </p>
      </div>
    );
  }

  return (
    <div className="border-danger/40 bg-danger/10 rounded-card border p-4">
      <p className="text-danger-soft text-2xs font-bold tracking-wide uppercase">{statusLabel}</p>
      <p className="text-muted mt-1 text-2xs leading-snug">
        {reason?.trim() ||
          (status === 'rejected'
            ? 'Your seller application was not approved. Contact support if you need help.'
            : 'Your seller account is suspended. Products and store settings are read-only.')}
      </p>
    </div>
  );
}

/** Store card, metrics, and seller tool nav — under ScreenBar. */
export function SellerHubBody({ flow, store }: SellerHubBodyProps) {
  const { pending, locked, metricItems, navItems, dashLoading, dashError, refetchDash, copied, copyStoreLink } = flow;

  return (
    <div className="flex flex-col gap-5 px-4 pt-4 pb-6">
      <VendorStatusBanner status={store.status} statusLabel={store.statusLabel} reason={store.suspensionReason} />

      <section className={cn('border-border-subtle bg-surface rounded-card border p-4', locked && 'opacity-50')}>
        <div className="flex items-start gap-3">
          <Avatar crest name={store.storeName} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-sm leading-normal font-bold text-ink">{store.storeName}</p>
            {store.slug ? (
              <p className="text-dim font-mono mt-0.5 truncate text-3xs tracking-wider">tapeya.com/shop/{store.slug}</p>
            ) : null}
            <div className="mt-2">
              <StatusBadge kind="vendor" status={store.status} />
            </div>
          </div>
        </div>

        {!pending ? (
          <div className="mt-3 flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => void copyStoreLink(store)}
              disabled={!store.slug}
            >
              {copied ? 'Copied' : 'Copy Store Link'}
            </Button>
            <Button asChild variant="secondary" className="flex-1">
              <Link to={store.slug ? shopPaths.vendor(store.slug) : shopPaths.home()}>View as Buyer</Link>
            </Button>
          </div>
        ) : null}
      </section>

      {dashError ? (
        <ErrorState title="Couldn't Load Metrics" onRetry={() => void refetchDash()} className="rounded-card" />
      ) : (
        <div className={cn('grid grid-cols-2 gap-2.5', locked && 'opacity-50')}>
          {metricItems.map((m) => (
            <div key={m.label} className="border-border-subtle bg-surface rounded-card border p-3.5">
              <p className="type-overline text-muted">{m.label}</p>
              <p
                className={cn(
                  'font-mono mt-1.5 text-title leading-normal font-bold tabular-nums',
                  m.tone === 'positive' ? 'text-positive-2' : m.tone === 'danger' ? 'text-danger-soft' : 'text-ink'
                )}
              >
                {dashLoading ? '—' : m.value}
              </p>
            </div>
          ))}
        </div>
      )}

      <nav aria-label="Seller Tools">
        <ListGroup className={cn(locked && 'opacity-50')}>
          {navItems.map((item) => (
            <ListRow
              key={item.to}
              to={item.comingSoon ? shopPaths.seller() : item.to}
              onClick={
                item.comingSoon
                  ? (e) => {
                      e.preventDefault();
                      toast({ title: 'Seller Tools Are Coming Soon', tone: 'info' });
                    }
                  : undefined
              }
              title={item.label}
              subtitle={item.note}
              trailing={
                item.count != null ? <span className="type-stat text-muted text-2xs">{item.count}</span> : undefined
              }
              chevron
            />
          ))}
        </ListGroup>
      </nav>

      <p className="text-dim text-center text-2xs leading-relaxed">
        Seller hub tools are live — store, products, orders, brands, and categories.
      </p>
    </div>
  );
}
