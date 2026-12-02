import { type ComponentProps, forwardRef, type ReactNode, useId } from 'react';

import { cn } from '@/shared/lib/cn';
import { CloseIcon, SearchIcon } from '@/shared/ui/icons';

/** Always has aria-label; clear control only when there is text to clear. */
export type SearchBarProps = Omit<ComponentProps<'input'>, 'onChange' | 'size' | 'type' | 'value'> & {
  value?: string | undefined;
  onValueChange?: ((value: string) => void) | undefined;
  onClear?: (() => void) | undefined;
  label?: string | undefined;
  /** Announced when results change (polite live region). */
  count?: ReactNode;
  inputClassName?: string | undefined;
};

export const SearchBar = forwardRef<HTMLInputElement, SearchBarProps>(function SearchBar(
  {
    value,
    onValueChange,
    onClear,
    placeholder = 'Search',
    label = 'Search',
    count,
    className,
    inputClassName,
    id: idProp,
    ...props
  },
  ref
) {
  const auto = useId();
  const id = idProp ?? auto;
  const hasValue = Boolean(value);

  const clear = () => {
    onValueChange?.('');
    onClear?.();
  };

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="bg-surface border-border focus-within:outline-brand flex h-12 items-center gap-2.5 rounded-field border px-3.5 focus-within:outline-2">
        <SearchIcon size="sm" className="text-muted shrink-0" />
        <input
          ref={ref}
          id={id}
          type="search"
          inputMode="search"
          aria-label={label}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onValueChange?.(event.target.value)}
          className={cn(
            'placeholder:text-muted/80 min-w-0 flex-1 bg-transparent font-medium text-ink outline-none',
            'text-body-lg',
            /* Hide WebKit clear — custom clear button */
            '[&::-webkit-search-cancel-button]:appearance-none',
            inputClassName
          )}
          {...props}
        />
        {hasValue ? (
          <button
            type="button"
            onClick={clear}
            aria-label="Clear Search"
            className="text-dim hover:text-ink focus-visible:outline-brand grid h-6 w-6 shrink-0 place-items-center rounded-full focus-visible:outline-2"
          >
            <CloseIcon size="xs" />
          </button>
        ) : null}
      </div>
      {count != null ? (
        <span className="text-dim text-2xs" aria-live="polite">
          {count}
        </span>
      ) : null}
    </div>
  );
});
