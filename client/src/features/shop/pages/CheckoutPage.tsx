import { DockScreen } from '@/shared/layout';
import { EmptyState, ErrorState, FormFieldsSkeleton, Skeleton } from '@/shared/ui/states';

import { shopPaths } from '../lib/shopPaths';
import { CheckoutFormBody, CheckoutFormFooter } from '../ui/CheckoutFormBody';
import { useCheckout } from '../ui/useCheckout';

export default function CheckoutPage() {
  const flow = useCheckout();
  const { isLoading, isError, refetch, lines, goCart } = flow;
  const ready = !isLoading && !isError && lines.length > 0;

  return (
    <DockScreen
      title="Billing Details"
      subtitle="Delivery and Payment"
      onBack={goCart}
      footer={ready ? <CheckoutFormFooter flow={flow} /> : undefined}
    >
      {isLoading ? (
        <div className="flex flex-col gap-4 px-4 pt-4" aria-busy="true" aria-label="Loading Checkout">
          <FormFieldsSkeleton rows={4} />
          <div className="border-border-subtle rounded-card border p-4">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-3 h-3 w-full" />
            <Skeleton className="mt-2 h-3 w-2/3" />
            <Skeleton className="mt-4 h-4 w-1/3" />
          </div>
          <Skeleton className="h-12 w-full rounded-field" />
        </div>
      ) : isError ? (
        <ErrorState page title="Couldn't Load Checkout" onRetry={() => void refetch()} />
      ) : !lines.length ? (
        <EmptyState
          size="lg"
          title="There's Nothing to Check Out"
          description="Your cart emptied — add something and come back."
          primaryAction={{ label: 'Continue Shopping', to: shopPaths.home() }}
          secondaryAction={{ label: 'View Cart', to: shopPaths.cart() }}
        />
      ) : (
        <CheckoutFormBody flow={flow} />
      )}
    </DockScreen>
  );
}
