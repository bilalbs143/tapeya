import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Single-card detail chrome shared by tournament / campaign / live-stream / player-stats.
 *
 * Bands (list-page rhythm):
 * [detailHeader] → divider → [detailTabs] → [detailBody]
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
      <div class="detail-page__body">
        <ng-content select="[detailBody]"></ng-content>
      </div>
    </section>
  `,
})
export class DetailPageComponent {}
