import { ChangeDetectionStrategy, Component, type ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/**
 * Single-card detail chrome shared by tournament / campaign / live-stream / player-stats / award show.
 *
 * Bands (list-page rhythm):
 * [detailHeader] → divider → [detailTabs] → [detailBody]
 *
 * From tablet width the card fills the viewport: header and tabs stay put and only the body
 * scrolls (a list tab's table fills the body instead). Styles: `_detail-page.scss`.
 */
@Component({
  selector: 'app-detail-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="app-surface-card detail-page overflow-hidden">
      <div class="app-surface-card__body">
        <ng-content select="[detailHeader]"></ng-content>
      </div>
      <div class="border-t border-border" role="presentation"></div>
      <ng-content select="[detailTabs]"></ng-content>
      <div #body class="detail-page__body">
        <ng-content select="[detailBody]"></ng-content>
      </div>
    </section>
  `,
})
export class DetailPageComponent {
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');

  constructor() {
    // The body is the scroller here (not the page), so it does what the layout does for the page:
    // a new tab or path starts at the top instead of keeping the last tab's scroll.
    const router = inject(Router);
    const pathOf = (url: string) => url.split(/[?#]/)[0];
    let lastPath = pathOf(router.url);
    router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((event) => {
        const path = pathOf(event.urlAfterRedirects);
        if (path !== lastPath) this.body().nativeElement.scrollTo({ top: 0 });
        lastPath = path;
      });
  }
}
