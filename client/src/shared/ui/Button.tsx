import type { ButtonHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/shared/lib/cn';

/**
 * Button — docs/APP_UI_KIT.md §4.
 * Hierarchy: primary (one per view) · secondary · tertiary (text) · ghost · danger ·
 * positive (go-live / scoring confirms only) · link. `outline` is deprecated → secondary.
 * Sizes: sm 36 (in-row) · md 44 (default; empty/error state actions) · lg 48 (sticky footer, auth).
 */
const buttonVariants = cva(
  [
    /* whitespace-nowrap: labels are one line — a wrapped label overflows the fixed button height. */
    'inline-flex items-center justify-center gap-2 rounded-button font-bold whitespace-nowrap',
    'transition-[transform,background-color,border-color,color] duration-120 ease-standard active:scale-[.98]',
    'focus-visible:outline-brand focus-visible:outline-2 focus-visible:outline-offset-2',
    'disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-brand text-white hover:bg-brand-hover',
        secondary: 'bg-surface-raised text-ink border border-border-subtle hover:border-border',
        tertiary: 'bg-transparent text-brand-text hover:bg-brand/10',
        ghost: 'bg-transparent text-muted hover:bg-surface-raised hover:text-ink',
        danger: 'bg-danger text-white hover:opacity-90',
        positive: 'bg-positive text-white hover:bg-positive-2',
        /** @deprecated Use `secondary`. */
        outline: 'bg-transparent text-ink border border-brand/55 hover:border-brand hover:bg-brand/10',
        link: 'bg-transparent text-brand-text underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-9 px-3.5 text-body-sm',
        md: 'h-11 px-4 text-body-sm',
        lg: 'h-12 px-5 text-body-lg',
      },
      block: {
        true: 'w-full',
      },
    },
    compoundVariants: [
      { variant: 'tertiary', size: 'sm', className: 'px-2' },
      { variant: 'tertiary', size: 'md', className: 'px-3' },
      { variant: 'link', className: 'h-auto px-0' },
    ],
    defaultVariants: { variant: 'primary', size: 'md' },
  }
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>['size']>;

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Sets aria-busy and disables; ignored when `asChild`. */
    loading?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  block,
  asChild = false,
  type = 'button',
  disabled,
  loading = false,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  const spinner = loading && !asChild;

  return (
    <Comp
      type={asChild ? undefined : type}
      disabled={disabled || spinner}
      aria-busy={spinner || undefined}
      className={cn(buttonVariants({ variant, size, block }), className)}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {spinner ? (
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5 shrink-0 animate-spin"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M12 3a9 9 0 1 0 9 9" />
            </svg>
          ) : null}
          {children}
        </>
      )}
    </Comp>
  );
}
