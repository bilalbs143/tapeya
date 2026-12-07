import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Three-band list chrome shared by ~30 server-paged list pages.
 *
 * Bands (project content into slots):
 * [listHeader] → divider → [listFilters] (optional) → [listBody]
 *
 * Empty filter slot collapses via `:empty` so pages without filters stay clean.
 */
@Component({
  selector: 'app-list-page-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="app-list-shell">
      <div class="app-list-page-card__header">
        <ng-content select="[listHeader]" />
      </div>
      <div class="app-list-page-card__filters">
        <ng-content select="[listFilters]" />
      </div>
      <div class="app-list-page-card__body">
        <ng-content select="[listBody]" />
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }

    .app-list-page-card__header,
    .app-list-page-card__filters {
      padding: var(--band-py) var(--band-px);
      box-sizing: border-box;
    }

    .app-list-page-card__filters {
      border-top: 1px solid var(--n-20);
    }

    /* Collapse unused slots (ignore whitespace text nodes). */
    .app-list-page-card__header:not(:has(*)),
    .app-list-page-card__filters:not(:has(*)) {
      display: none;
    }

    /* Filters as first band: no divider above. */
    .app-list-page-card__header:not(:has(*)) + .app-list-page-card__filters {
      border-top: none;
    }

    .app-list-page-card__body {
      position: relative;
      border-top: 1px solid var(--n-20);
    }

    /* Body as only band (no header/filters): drop top divider. */
    .app-list-page-card__header:not(:has(*)) + .app-list-page-card__filters:not(:has(*)) + .app-list-page-card__body {
      border-top: none;
    }
  `,
})
export class ListPageCardComponent {}
