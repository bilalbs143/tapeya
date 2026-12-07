/** CSS class that zeros transitions (see theme.css). Shared by theme swap + route nav. */
export const THEME_SWAP_CLASS = 'theme-swap-in-progress';

/**
 * Pause CSS transitions for two animation frames so color/background flips
 * (theme tokens, late PrimeNG style injection) do not visibly animate.
 */
export function pauseDocumentTransitions(htmlElement: HTMLElement = document.documentElement): void {
  htmlElement.classList.add(THEME_SWAP_CLASS);
}

/** Clear {@link pauseDocumentTransitions} after the next two frames. */
export function resumeDocumentTransitions(htmlElement: HTMLElement = document.documentElement): void {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      htmlElement.classList.remove(THEME_SWAP_CLASS);
    });
  });
}

/**
 * Applies light/dark document classes with transitions suppressed for two
 * animation frames (add class → toggle theme → paint → remove class).
 *
 * Without this, any element with a `transition` on a color/background that
 * reads a theme token (table row hover, row-action icons) visibly animates
 * through the old theme's resolved value — the token flips instantly, but
 * the transition still fires on that value change.
 *
 * No-ops when the document already matches `theme`.
 */
export function applyDocumentTheme(theme: string, htmlElement: HTMLElement = document.documentElement): void {
  const wantDark = theme === 'dark';
  const hasDark = htmlElement.classList.contains('dark-theme');
  const hasLight = htmlElement.classList.contains('light-theme');
  if (wantDark ? hasDark && !hasLight : hasLight && !hasDark) {
    return;
  }

  pauseDocumentTransitions(htmlElement);
  if (wantDark) {
    htmlElement.classList.add('dark-theme');
    htmlElement.classList.remove('light-theme');
  } else {
    htmlElement.classList.remove('dark-theme');
    htmlElement.classList.add('light-theme');
  }
  resumeDocumentTransitions(htmlElement);
}
