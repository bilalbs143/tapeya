import { type ReactNode, type UIEvent, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';

import { KeyboardInsetPad } from '@/shared/layout/KeyboardInsetPad';
import { cn } from '@/shared/lib/cn';
import { CloseIcon } from '@/shared/ui/icons';

export const DialogClose = DialogPrimitive.Close;
export const DialogPortal = DialogPrimitive.Portal;

function Overlay({ className }: { className?: string }) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        'fixed inset-0 z-50 bg-veil-deep backdrop-blur-[2px]',
        'data-[state=open]:animate-overlay-in data-[state=closed]:animate-overlay-out',
        className
      )}
    />
  );
}

type BaseDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Rare layout override for the inner column (e.g. a fixed-height comment sheet). The column is already
   * `flex flex-col` and height-capped; don't add `max-h`, `p-0`, `overflow` or `gap` here.
   */
  contentClassName?: string | undefined;
  /** Rare position overrides (e.g. full-height Declare Squad, a coloured hero that needs `overflow-hidden`). */
  shellClassName?: string | undefined;
  showClose?: boolean;
  /** Sheet handle — default on when dismissible; hidden at `tab+`. */
  showHandle?: boolean | undefined;
  /** Phone: fill the screen below the status bar (long editors like Declare Squad). Desktop is unchanged. */
  fullHeight?: boolean | undefined;
  /** When false, blocks outside click / Escape / close affordance (wicket summary). */
  dismissible?: boolean;
  /** Optional Radix open-focus override — set at the call site when needed. */
  onOpenAutoFocus?: ((event: Event) => void) | undefined;
  children: ReactNode;
};

/**
 * Phone: bottom sheet + slide. Desktop (`tab+`): card centred with `inset-0 m-auto`
 * (not translate) so dialog-in/out can scale without fighting position.
 *
 * Layout contract (docs/APP_UI_KIT.md §Dialogs): children are `DialogHeader` → `DialogBody` → `DialogFooter`
 * (wrap body + footer in `DialogForm` for a form). The sheet caps its own height; `DialogBody` is the only
 * scroller, so header and footer always stay on screen. Don't add scroll areas or `max-h` inside a sheet.
 */
export function BaseDialog({
  open,
  onOpenChange,
  contentClassName,
  shellClassName,
  showClose = true,
  showHandle,
  fullHeight = false,
  dismissible = true,
  onOpenAutoFocus,
  children,
}: BaseDialogProps) {
  const canClose = dismissible;
  const showX = showClose && canClose;
  const handleVisible = showHandle ?? canClose;

  function blockDismiss(event: Event) {
    if (!canClose) event.preventDefault();
  }

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!canClose && !next) return;
        onOpenChange(next);
      }}
    >
      <DialogPortal>
        <Overlay />
        <DialogPrimitive.Content
          className={cn(
            'bg-surface border-border fixed z-50 flex flex-col text-ink focus:outline-none',
            // Phone sheet — KeyboardInsetPad owns the bottom safe/keyboard fill (no border-b).
            'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-sheet border-x border-t',
            fullHeight && 'max-tab:top-[max(48px,env(safe-area-inset-top))] max-tab:max-h-none',
            'max-tab:data-[state=open]:animate-sheet-in max-tab:data-[state=closed]:animate-sheet-out',
            // Desktop card — margin box centres; transform left for scale-only motion.
            'tab:inset-0 tab:m-auto tab:h-fit tab:max-h-[min(90dvh,720px)] tab:w-full tab:max-w-dialog',
            'tab:overflow-hidden tab:rounded-card tab:border tab:shadow-pop',
            'tab:data-[state=open]:animate-dialog-in tab:data-[state=closed]:animate-dialog-out',
            shellClassName
          )}
          onOpenAutoFocus={onOpenAutoFocus}
          onPointerDownOutside={blockDismiss}
          onEscapeKeyDown={blockDismiss}
          onInteractOutside={blockDismiss}
        >
          {/* Phone: 16px handle strip. Without a handle, DialogHeader adds the same 16px itself, so titles sit at
              one height either way and a full-bleed hero (wicket summary) can start at the very top. */}
          {handleVisible ? (
            <span aria-hidden className="flex h-4 shrink-0 items-end justify-center tab:hidden">
              <span className="bg-surface-raised block h-1 w-9 rounded-full" />
            </span>
          ) : null}
          <div
            data-handle={handleVisible ? 'true' : 'false'}
            data-close={showX ? 'true' : 'false'}
            className={cn('group/dialog flex min-h-0 flex-1 flex-col', contentClassName)}
          >
            {children}
          </div>
          {showX ? (
            <DialogPrimitive.Close
              aria-label="Close"
              // Centred on the title's first line: phone 16 strip + 12 pad + 10 = 38; tab 20 pad + 12.5 = 32.
              className="text-muted hover:text-ink focus-visible:outline-brand absolute top-[18px] right-3 z-10 grid h-10 w-10 place-items-center rounded-icon transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 tab:top-3"
            >
              <CloseIcon size="xs" />
            </DialogPrimitive.Close>
          ) : null}
          <KeyboardInsetPad />
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogPrimitive.Root>
  );
}

/**
 * Title + optional one-line description. Never scrolls; `pr-14` clears the close button (`pr-5` without one).
 * Its hairline shows only while the body below is scrolled.
 */
export function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'flex shrink-0 flex-col gap-1 border-b border-transparent px-5 pt-3 pr-14 pb-3 transition-colors tab:pt-5',
        'max-tab:group-data-[handle=false]/dialog:pt-7 group-data-[close=false]/dialog:pr-5',
        'group-has-[[data-scrolled]]/dialog:border-border-subtle',
        className
      )}
      {...props}
    />
  );
}

export function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn('type-page-title text-ink', className)} {...props} />;
}

export function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('text-muted text-body-sm', className)} {...props} />;
}

/**
 * The sheet's only scroll area. `pt-1` + header `pb-3` = 16px under the header (and room for focus rings).
 * As the last child (no footer) it pads the home indicator itself.
 */
export function DialogBody({ className, onScroll, ...props }: React.ComponentProps<'div'>) {
  const [scrolled, setScrolled] = useState(false);
  return (
    <div
      data-scrolled={scrolled || undefined}
      onScroll={(event: UIEvent<HTMLDivElement>) => {
        setScrolled(event.currentTarget.scrollTop > 0);
        onScroll?.(event);
      }}
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-1 pb-5',
        'last:pb-[max(20px,var(--safe-above-keyboard))]',
        className
      )}
      {...props}
    />
  );
}

/** Labelled group inside `DialogBody` (menu groups, option sets). Spacing between groups comes from the body gap. */
/**
 * Class for a pinned control row inside `DialogHeader` (search, chips, slot cards). The header's `pr-14` clears the
 * close button for the title; a full-width row reaches back into that gutter, but only while the close button shows.
 */
export const DIALOG_HEADER_ROW = 'mt-2 group-data-[close=true]/dialog:-mr-9';

export function DialogSection({
  label,
  tone = 'default',
  className,
  children,
  ...props
}: React.ComponentProps<'section'> & { label?: ReactNode; tone?: 'default' | 'danger' }) {
  return (
    <section className={cn('flex flex-col gap-2', className)} {...props}>
      {label ? (
        <h3 className={cn('type-overline', tone === 'danger' ? 'text-danger-soft' : 'text-muted')}>{label}</h3>
      ) : null}
      {children}
    </section>
  );
}

/** A form that holds `DialogBody` + `DialogFooter`, keeping the body scrollable (a bare `<form>` breaks it). */
export function DialogForm({ className, ...props }: React.ComponentProps<'form'>) {
  return <form className={cn('flex min-h-0 flex-1 flex-col', className)} {...props} />;
}

export function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        // Same dock chrome as watch CommentComposer (`COMMENT_COMPOSE_DOCK_WATCH`):
        // opaque surface + ≥10px / home-indicator; keyboard lift is KeyboardInsetPad on the sheet.
        'border-border-subtle bg-surface isolate flex shrink-0 items-center gap-2 border-t px-4 pt-3',
        'pb-[max(10px,var(--safe-above-keyboard))]',
        '[&>*:last-child]:flex-1 tab:justify-end tab:[&>*:last-child]:flex-none',
        className
      )}
      {...props}
    />
  );
}
