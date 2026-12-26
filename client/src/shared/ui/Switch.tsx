import type { ComponentProps, ReactNode } from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';

import { cn } from '@/shared/lib/cn';

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'bg-border data-[state=checked]:bg-brand focus-visible:outline-brand relative h-5 w-[34px] shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:pointer-events-none disabled:opacity-40',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="bg-muted data-[state=checked]:bg-white block h-4 w-4 translate-x-0.5 rounded-full transition-transform data-[state=checked]:translate-x-[16px]" />
    </SwitchPrimitive.Root>
  );
}

export type SwitchRowProps = Omit<ComponentProps<typeof SwitchPrimitive.Root>, 'className'> & {
  label: ReactNode;
  description?: ReactNode;
  /** Bordered control box (sheets / forms). Off when the row already sits inside a card. */
  boxed?: boolean | undefined;
  className?: string | undefined;
};

/** Title + hint + switch. Same type as `RadioItem`; the whole row toggles. */
export function SwitchRow({ label, description, boxed = false, className, disabled, ...props }: SwitchRowProps) {
  return (
    <label
      className={cn(
        'flex min-h-11 shrink-0 cursor-pointer items-center gap-3 py-2.5',
        boxed && 'bg-surface border-border min-h-13 rounded-field border px-3.5',
        disabled && 'cursor-not-allowed opacity-40',
        className
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body-sm leading-tight font-semibold text-ink">{label}</span>
        {description ? <span className="type-meta text-muted">{description}</span> : null}
      </span>
      <Switch disabled={disabled} {...props} />
    </label>
  );
}
