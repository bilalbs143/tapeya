import { type ReactNode } from 'react';
import { Link, type To } from 'react-router-dom';

import { KeyboardInsetPad } from '@/shared/layout/KeyboardInsetPad';
import { useKeepFocusedFieldVisible } from '@/shared/layout/useKeepFocusedFieldVisible';
import { cn } from '@/shared/lib/cn';
import { useKeyboardInset } from '@/shared/native/useKeyboardInset';
import { ChevronLeftIcon } from '@/shared/ui/icons';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';

import { AuthHero } from './AuthHero';

type AuthBack =
  | { to: To; state?: unknown; label?: string; onClick?: undefined }
  | { onClick: () => void; label?: string; to?: undefined; state?: undefined };

type AuthShellProps = {
  children?: ReactNode;
  footer?: ReactNode;
  action?: ReactNode;
  back?: AuthBack | undefined;
  title?: ReactNode;
  description?: ReactNode;
  className?: string | undefined;
};

type ChromeTone = 'overlay' | 'plain';

const CHROME_BUTTON: Record<ChromeTone, string> = {
  overlay: 'bg-black/30 text-white ring-1 ring-white/15 backdrop-blur-md hover:bg-black/45 hover:text-white',
  plain: 'border-border-subtle text-body hover:text-ink border',
};

function AuthBackButton({ back, tone }: { back: AuthBack; tone: ChromeTone }) {
  const className = cn(
    'focus-visible:outline-brand grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2',
    CHROME_BUTTON[tone]
  );
  const icon = <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.2} />;
  const label = back.label ?? 'Back';

  if (back.to) {
    return (
      <Link to={back.to} state={back.state} aria-label={label} className={className}>
        {icon}
      </Link>
    );
  }

  return (
    <button type="button" onClick={back.onClick} aria-label={label} className={className}>
      {icon}
    </button>
  );
}

function AuthChrome({ back, tone, className }: { back?: AuthBack | undefined; tone: ChromeTone; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between', className)}>
      {back ? <AuthBackButton back={back} tone={tone} /> : <span className="h-9 w-9 shrink-0" aria-hidden />}
      <ThemeToggle className={cn('h-9 w-9 rounded-full', CHROME_BUTTON[tone])} />
    </div>
  );
}

/**
 * Auth layout — stadium hero with the form on a sheet that rises over it (phone);
 * hero left / form right from `lg`.
 *
 * Phone mirrors a docked app page (Edit Profile): fixed frame → hero (header) →
 * form scroller (`data-page-scroll`) → pinned action bar → `KeyboardInsetPad`.
 * The hero takes the spare height (floor 170px; a slim strip while typing), the form
 * scrolls on its own, and Continue stays above the keyboard. Focus reveal is the
 * shared minimal `scrollBy` — the frame itself never moves.
 */
export function AuthShell({ children, footer, action, back, title, description, className }: AuthShellProps) {
  const keyboardOpen = useKeyboardInset() > 0;
  useKeepFocusedFieldVisible();

  return (
    <div className="bg-surface fixed inset-0 flex flex-col overflow-hidden lg:flex-row">
      <div
        className={cn(
          'relative flex-1 lg:h-full lg:w-[54%] lg:flex-none',
          keyboardOpen ? 'min-h-[calc(env(safe-area-inset-top)+84px)]' : 'min-h-[170px]'
        )}
      >
        <AuthHero compact={keyboardOpen} />
        <AuthChrome
          back={back}
          tone="overlay"
          className="absolute inset-x-0 top-0 px-4 pt-[max(12px,env(safe-area-inset-top))] lg:hidden"
        />
      </div>

      <div className="relative z-10 -mt-6 flex min-h-0 flex-col lg:mt-0 lg:h-full lg:flex-1 lg:overflow-y-auto">
        <AuthChrome back={back} tone="plain" className="hidden shrink-0 lg:flex lg:px-12 lg:pt-6" />

        <section
          data-page-scroll=""
          className="bg-surface rounded-t-sheet min-h-0 overflow-y-auto overscroll-y-contain px-6 pt-6 pb-2 lg:mt-auto lg:shrink-0 lg:overflow-visible lg:rounded-none lg:px-12 lg:pt-10 lg:pb-0"
        >
          <div className={cn('mx-auto flex w-full max-w-[420px] flex-col', className)}>
            {title || description ? (
              <div className="flex flex-col gap-1 pb-5 lg:gap-1.5 lg:pb-6">
                {title ? (
                  <h1 className="text-display-sm lg:text-display font-extrabold tracking-tight text-ink">{title}</h1>
                ) : null}
                {description ? <p className="text-muted max-w-[40ch] text-sm leading-relaxed">{description}</p> : null}
              </div>
            ) : null}

            {children ? <div className="flex flex-col">{children}</div> : null}
          </div>
        </section>

        {action || footer ? (
          <div
            className={cn(
              'bg-surface shrink-0 px-6 pt-3 pb-[max(20px,var(--safe-above-keyboard))] lg:mb-auto lg:px-12 lg:pt-6 lg:pb-10',
              keyboardOpen && 'border-border-subtle border-t lg:border-t-0'
            )}
          >
            <div className="mx-auto w-full max-w-[420px]">
              {action}
              {/* Sign-up / log-in switch steps aside while typing — the keyboard needs the room. */}
              {footer ? (
                <div
                  className={cn('pt-4 text-center lg:pt-6', action ? null : 'pt-0', keyboardOpen && 'hidden lg:block')}
                >
                  {footer}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* Stacked (phone-style) layout runs to `lg`, past the pad's default `tab:hidden`. */}
      <KeyboardInsetPad className="tab:block lg:hidden" />
    </div>
  );
}

export function AuthSwitch({ prompt, to, label, state }: { prompt: string; to: To; label: string; state?: unknown }) {
  return (
    <span className="text-sm text-muted">
      {prompt}{' '}
      <Link
        to={to}
        state={state}
        className="text-ink decoration-brand font-bold underline decoration-2 underline-offset-[5px]"
      >
        {label}
      </Link>
    </span>
  );
}
