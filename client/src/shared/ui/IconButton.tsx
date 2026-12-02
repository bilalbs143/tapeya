import { type ButtonHTMLAttributes, forwardRef } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/shared/lib/cn';

/**
 * Icon-only button — docs/APP_UI_KIT.md §4.3. Required `label` for a11y.
 * Sizes: sm 36 (top bar, ScreenBar actions, in-row — keep 8px between neighbours) · md 44 (default) · lg 48.
 */
const iconButtonVariants = cva(
  [
    'grid shrink-0 place-items-center transition-[transform,background-color,color] duration-120 ease-standard',
    'disabled:pointer-events-none disabled:opacity-40',
  ],
  {
    variants: {
      size: {
        sm: 'h-9 w-9',
        md: 'h-11 w-11',
        lg: 'h-12 w-12',
      },
      variant: {
        ghost:
          'text-muted hover:text-ink hover:bg-surface-raised focus-visible:outline-brand focus-visible:outline-2 focus-visible:outline-offset-2',
        subtle:
          'bg-surface-raised text-body hover:text-ink focus-visible:outline-brand focus-visible:outline-2 focus-visible:outline-offset-2',
        outline:
          'border border-border bg-surface text-body hover:text-ink focus-visible:outline-brand focus-visible:outline-2 focus-visible:outline-offset-2',
        /** Default control over camera / media underlay. */
        media:
          'bg-black/45 text-white backdrop-blur-md hover:bg-black/55 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
        /** Pressed / alternate capture state (e.g. rear camera, chat visible). */
        mediaActive:
          'bg-white/20 text-white ring-1 ring-white/35 backdrop-blur-md active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
        /** Destructive media state (e.g. mic muted). */
        mediaDanger:
          'bg-danger/25 text-danger-soft ring-1 ring-danger-soft/40 backdrop-blur-md active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
        danger:
          'text-danger-soft hover:bg-danger/12 focus-visible:outline-brand focus-visible:outline-2 focus-visible:outline-offset-2',
      },
      round: {
        true: 'rounded-full',
        false: 'rounded-icon',
      },
    },
    defaultVariants: { size: 'md', variant: 'ghost', round: false },
  }
);

export type IconButtonSize = NonNullable<VariantProps<typeof iconButtonVariants>['size']>;
export type IconButtonVariant = NonNullable<VariantProps<typeof iconButtonVariants>['variant']>;

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof iconButtonVariants> & {
    label: string;
    asChild?: boolean | undefined;
  };

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, size, variant, round, className, children, asChild = false, ...props },
  ref
) {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      ref={ref}
      type={asChild ? undefined : 'button'}
      className={cn(iconButtonVariants({ size, variant, round }), className)}
      {...props}
      aria-label={label}
      title={label}
    >
      {children}
    </Comp>
  );
});
