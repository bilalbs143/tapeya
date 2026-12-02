import { Button } from '@/shared/ui/Button';
import { CountryCityFields } from '@/shared/ui/CountryCityFields';
import { FieldMessage } from '@/shared/ui/Field';
import { Form, FormSection } from '@/shared/ui/Form';
import { Input, Textarea } from '@/shared/ui/Input';
import { StickyActionBar } from '@/shared/ui/StickyActionBar';

import { formatPkr } from '../lib/money';
import { MoneyRows } from './MoneyRows';
import type { useCheckout } from './useCheckout';

type CheckoutFlow = ReturnType<typeof useCheckout>;

type CheckoutFormBodyProps = {
  flow: CheckoutFlow;
};

/** Sticky Place Order — page owns PageDock / DockScreen. */
export function CheckoutFormFooter({ flow }: CheckoutFormBodyProps) {
  const { placeLabel, placing } = flow;
  return (
    <StickyActionBar>
      <Button type="submit" form="shop-checkout" block loading={placing}>
        {placeLabel}
      </Button>
    </StickyActionBar>
  );
}

/** Delivery fields and order summary — page owns PageDock / DockScreen. */
export function CheckoutFormBody({ flow }: CheckoutFormBodyProps) {
  const {
    me,
    address,
    city,
    country,
    notes,
    setNotes,
    errors,
    setAddressDraft,
    setCityDraft,
    setCountryDraft,
    clearAddressError,
    clearCityError,
    totals,
    placeOrder,
  } = flow;

  return (
    <Form id="shop-checkout" density="compact" onSubmit={(e) => void placeOrder(e)} className="px-4 pt-3.5 pb-4">
      <FormSection title="Who & Where">
        <Input
          label="Full Name"
          value={me?.name ?? ''}
          readOnly
          hint="From your profile"

          autoComplete="name"
        />

        <Input
          label="Phone"
          type="tel"
          value={me?.phone ?? ''}
          readOnly
          hint="From your profile"

          autoComplete="tel"
        />

        <Input
          label="Email Address"
          type="email"
          value={me?.email ?? ''}
          readOnly
          hint="From your profile"

          autoComplete="email"
        />

        <Textarea
          label="Address"
          required
          value={address}
          onChange={(e) => {
            setAddressDraft(e.target.value);
            clearAddressError();
          }}
          placeholder="Street Address"
          error={errors.address}
          className="min-h-20"
        />

        <CountryCityFields
          country={country}
          city={city}
          required
          onCountryChange={(v) => {
            setCountryDraft(v);
            clearCityError();
          }}
          onCityChange={(v) => {
            setCityDraft(v);
            clearCityError();
          }}
          {...(errors.city ? { cityError: errors.city } : {})}
          layout="row"
          triggerClassName="h-12 rounded-field text-body-sm font-semibold"
        />

        <Input
          label="Notes (Optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Order Notes"
        />
      </FormSection>

      <section className="border-border-subtle bg-surface rounded-card border p-4">
        <h2 className="type-overline mb-3 text-ink">Order Summary</h2>
        <MoneyRows
          rows={[
            ['Subtotal', formatPkr(totals.subtotal)],
            ['Shipping', city ? formatPkr(totals.shipping) : 'Calculated on City'],
          ]}
          total={city ? formatPkr(totals.total) : `${formatPkr(totals.subtotal)} +`}
        />
      </section>

      <FieldMessage error={errors.address || errors.city} />
    </Form>
  );
}
