import { Button } from '@/shared/ui/Button';
import { StatusBadge } from '@/shared/ui/StatusBadge';

import { formatPkr } from '../lib/money';
import { MoneyRows } from './MoneyRows';
import { SellerContactCard } from './SellerContactCard';
import type { useOrderDetail } from './useOrderDetail';

type OrderDetailFlow = ReturnType<typeof useOrderDetail>;

type OrderDetailBodyProps = {
  flow: OrderDetailFlow;
};

/** Status card, items, totals, cancel / contact footer. */
export function OrderDetailBody({ flow }: OrderDetailBodyProps) {
  const { order, vendor, itemsHeading, nonCancelNote, cancelling, onCancel } = flow;

  if (!order) return null;

  const moneyRows: Array<[string, string] | [string, string, 'positive']> = [
    ['Subtotal', formatPkr(order.subtotal)],
    ['Shipping', formatPkr(order.shippingAmount)],
  ];
  if (order.discountAmount) {
    moneyRows.push(['Discount', `− ${formatPkr(order.discountAmount)}`, 'positive']);
  }

  return (
    <div className="flex flex-col gap-3 px-4 pt-4 pb-6">
      <section className="border-border-subtle bg-surface rounded-card border p-4">
        <div className="flex items-start gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-body-sm leading-normal font-bold tracking-wider text-ink">
              {order.orderNumber}
            </p>
            {order.placedLabel ? <p className="type-overline text-dim mt-1.5">Placed {order.placedLabel}</p> : null}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <StatusBadge kind="order" status={order.status} />
            <StatusBadge
              kind="order"
              status={order.paid ? 'delivered' : 'pending'}
              label={order.paid ? 'Paid' : 'Unpaid'}
            />
          </div>
        </div>

        <div className="border-border-subtle mt-3.5 border-t pt-3">
          <p className="type-overline text-muted">Delivering To</p>
          <p className="mt-1.5 text-2xs leading-relaxed text-body">{order.deliveryLabel}</p>
        </div>
      </section>

      {!order.canCancel && order.status !== 'cancelled' ? <SellerContactCard vendor={vendor} /> : null}

      <section className="border-border-subtle bg-surface overflow-hidden rounded-card border">
        <h2 className="type-overline border-border-subtle border-b px-4 py-3 text-ink">{itemsHeading}</h2>
        <ul className="divide-border-subtle flex flex-col divide-y">
          {order.items.map((it) => (
            <li key={it.id} className="flex gap-3 p-3.5">
              <span className="bg-surface-raised aspect-shop-product w-14 shrink-0 overflow-hidden rounded-panel">
                {it.imageUrl ? <img src={it.imageUrl} alt="" className="h-full w-full object-contain" /> : null}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="line-clamp-2 text-2xs leading-snug font-bold text-ink">{it.name}</span>
                {it.storeName ? <span className="text-dim text-2xs">{it.storeName}</span> : null}
                <span className="font-mono text-2xs font-semibold text-muted tabular-nums">
                  {formatPkr(it.unitPrice)} × {it.quantity}
                </span>
              </span>
              <span className="font-mono shrink-0 text-2xs font-bold text-ink tabular-nums">
                {formatPkr(it.totalPrice)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-border-subtle bg-surface rounded-card border p-4">
        <h2 className="type-overline mb-3 text-ink">Totals</h2>
        <MoneyRows rows={moneyRows} total={formatPkr(order.total)} />
      </section>

      {order.canCancel ? (
        <Button
          variant="secondary"
          className="text-danger-soft border-danger/40 bg-surface-raised"
          block
          loading={cancelling}
          onClick={() => void onCancel()}
        >
          Cancel Order
        </Button>
      ) : order.status === 'cancelled' ? (
        <p className="text-dim px-1 text-center text-2xs leading-relaxed">
          This order was cancelled. Nothing was charged.
        </p>
      ) : (
        <p className="text-dim px-1 text-center text-2xs leading-relaxed">{nonCancelNote}</p>
      )}
    </div>
  );
}
