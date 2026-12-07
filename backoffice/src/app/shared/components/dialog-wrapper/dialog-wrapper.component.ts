import { afterNextRender, booleanAttribute, Component, DestroyRef, ElementRef, inject, input, signal } from '@angular/core';
import { TablerIconsModule } from 'angular-tabler-icons';
import { Button } from 'primeng/button';

import { injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';

/**
 * Finds the dialog shell's scroll region — the same boxes the "Dialog shell"
 * rules in globals.css turn into the scroller (the body sibling(s) of
 * `.dialog-actions`, or a direct body child when there is no footer).
 */
const SHELL_SCROLLER = [
  ':scope > :not(.dialog-wrapper__header, .dialog-actions, .dialog-sticky-band):not(:has(.dialog-actions))',
  ':scope :has(> .dialog-actions) > :not(.dialog-actions, .dialog-sticky-band):not(:has(.dialog-actions))',
].join(', ');

@Component({
  selector: 'app-dialog-wrapper',
  standalone: true,
  templateUrl: './dialog-wrapper.component.html',
  imports: [TablerIconsModule, Button],
  styleUrl: './dialog-wrapper.component.scss',
  host: {
    // Scroll-edge cues: shadows on the fixed header/footer only while body
    // content is actually hidden behind them (styles: globals.css).
    '[class.is-scrolled]': 'scrolled()',
    '[class.has-more-below]': 'moreBelow()',
  },
})
export class DialogWrapperComponent {
  private static nextId = 0;

  public readonly titleId = `app-dialog-title-${DialogWrapperComponent.nextId++}`;

  /** Main dialog title rendered in the header (also drives aria-labelledby on the host dialog). */
  public readonly title = input('');
  /** Toggle visibility of the close button. */
  public readonly showClose = input(true, { transform: booleanAttribute });

  public readonly dialogRef = injectDialogRef();
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);

  /** Body is scrolled away from the top — header casts a shadow. */
  protected readonly scrolled = signal(false);
  /** Body has content below the fold — footer casts a shadow. */
  protected readonly moreBelow = signal(false);

  constructor() {
    afterNextRender(() => {
      this.labelHostDialog();
      this.watchScrollEdges();
    });
  }

  public close(): void {
    this.dialogRef.close();
  }

  private labelHostDialog(): void {
    const label = this.title()?.trim();
    if (!label) {
      return;
    }
    const dialog = this.host.nativeElement.closest('[role="dialog"]');
    if (dialog) {
      dialog.setAttribute('aria-labelledby', this.titleId);
      dialog.removeAttribute('aria-label');
    }
  }

  /**
   * Tracks the shell scroller. Content can swap after open (loading → loaded,
   * @if branches, uploads), so the scroller is re-resolved on DOM mutations and
   * its size/content observed; all work is coalesced into one frame.
   */
  private watchScrollEdges(): void {
    const hostEl: HTMLElement = this.host.nativeElement;
    let scroller: HTMLElement | null = null;
    let frame = 0;

    const measure = (): void => {
      if (!scroller) {
        this.scrolled.set(false);
        this.moreBelow.set(false);
        return;
      }
      const { scrollTop, scrollHeight, clientHeight } = scroller;
      this.scrolled.set(scrollTop > 1);
      this.moreBelow.set(scrollTop + clientHeight < scrollHeight - 1);
    };

    const resizeObserver = new ResizeObserver(() => measure());

    const resolve = (): void => {
      frame = 0;
      const next = hostEl.querySelector<HTMLElement>(SHELL_SCROLLER);
      if (next !== scroller) {
        scroller = next;
      }
      resizeObserver.disconnect();
      if (scroller) {
        resizeObserver.observe(scroller);
        for (const child of Array.from(scroller.children)) {
          resizeObserver.observe(child);
        }
      }
      measure();
    };

    const schedule = (): void => {
      if (!frame) {
        frame = requestAnimationFrame(resolve);
      }
    };

    // `scroll` doesn't bubble — capture it at the host.
    const onScroll = (event: Event): void => {
      if (event.target === scroller) {
        measure();
      }
    };

    const mutationObserver = new MutationObserver(schedule);
    mutationObserver.observe(hostEl, { childList: true, subtree: true });
    hostEl.addEventListener('scroll', onScroll, { capture: true, passive: true });
    resolve();

    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(frame);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      hostEl.removeEventListener('scroll', onScroll, { capture: true });
    });
  }
}
