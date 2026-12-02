import { type ComponentProps, createContext, useContext, useState } from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';

import { cn } from '@/shared/lib/cn';

/**
 * `underline` — page / section tabs: full-bleed row, 1px divider, 2px brand underline on the active tab.
 *   Scrolls sideways when the labels don't fit. Place it edge to edge (no wrapper padding or border):
 *   the list's `px-1` + trigger `px-3` puts the first label on the 16px page gutter.
 * `segmented` / `pill` — compact switches inside a card or bar.
 * `chip` — scrollable filter chips.
 */
export type TabsVariant = 'underline' | 'segmented' | 'pill' | 'chip';

const TabsVariantCtx = createContext<TabsVariant>('underline');

export function Tabs(props: ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root {...props} />;
}

export type TabsListProps = ComponentProps<typeof TabsPrimitive.List> & {
  variant?: TabsVariant | undefined;
  /** `underline` only — draw the 1px divider under the row (default). Turn off over media. */
  divider?: boolean | undefined;
};

export function TabsList({ className, variant = 'underline', divider = true, ...props }: TabsListProps) {
  return (
    <TabsVariantCtx.Provider value={variant}>
      <TabsPrimitive.List
        className={cn(
          /*
           * underline / chip scroll sideways, and overflow-x-auto forces overflow-y to scroll as well — so
           * nothing may poke out vertically: the divider is an inset shadow (takes no space, painted under
           * the triggers' underline) and focus rings are drawn inside the trigger.
           */
          variant === 'underline' && 'no-scrollbar flex items-center overflow-x-auto px-1',
          variant === 'underline' && divider && 'shadow-[inset_0_-1px_0_var(--color-border-subtle)]',
          variant === 'chip' && 'no-scrollbar flex items-center gap-1.5 overflow-x-auto',
          variant === 'segmented' &&
            'border-border bg-surface inline-flex w-fit items-center gap-0.5 rounded-field border p-0.5',
          variant === 'pill' &&
            'bg-page-deep border-border-subtle inline-flex items-center gap-1 rounded-full border p-1',
          className
        )}
        {...props}
      />
    </TabsVariantCtx.Provider>
  );
}

export function TabsTrigger({
  className,
  onPointerDown,
  onKeyDown,
  onBlur,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  const variant = useContext(TabsVariantCtx);
  /*
   * Radix focuses the trigger from script on mousedown, and Chrome matches :focus-visible for script focus —
   * so a plain click drew the keyboard ring. Remember that focus came from a pointer and ring only keyboard
   * focus; any key press (arrows move focus to another trigger) or blur hands the ring back.
   */
  const [pointerFocus, setPointerFocus] = useState(false);

  return (
    <TabsPrimitive.Trigger
      data-pointer-focus={pointerFocus ? '' : undefined}
      onPointerDown={(event) => {
        setPointerFocus(true);
        onPointerDown?.(event);
      }}
      onKeyDown={(event) => {
        setPointerFocus(false);
        onKeyDown?.(event);
      }}
      onBlur={(event) => {
        setPointerFocus(false);
        onBlur?.(event);
      }}
      className={cn(
        'outline-brand shrink-0 outline-none focus-visible:not-data-pointer-focus:outline-2 focus-visible:not-data-pointer-focus:outline-solid',
        /* Same weight active and inactive so labels never shift; colour + underline mark the active tab. */
        variant === 'underline' &&
          'text-muted hover:text-ink data-[state=active]:border-brand data-[state=active]:text-ink min-h-11 border-b-2 border-transparent px-3 text-body-sm font-semibold whitespace-nowrap -outline-offset-2',
        variant === 'chip' &&
          'border-border-subtle bg-surface text-muted data-[state=active]:bg-brand flex min-h-9 items-center rounded-icon border px-3 text-2xs font-semibold whitespace-nowrap -outline-offset-4 data-[state=active]:border-transparent data-[state=active]:text-white data-[state=active]:outline-white',
        variant === 'segmented' &&
          'text-muted data-[state=active]:bg-brand min-h-9 rounded-nest px-3.5 text-body-sm font-semibold outline-offset-1 data-[state=active]:text-white',
        variant === 'pill' &&
          'text-muted hover:text-ink data-[state=active]:bg-brand rounded-full px-4 py-1.5 text-body-sm font-semibold outline-offset-1 data-[state=active]:text-white',
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('mt-4 outline-none focus-visible:outline-none', className)} {...props} />;
}
