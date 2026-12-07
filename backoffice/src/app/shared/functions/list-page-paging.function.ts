import type { FormGroup } from '@angular/forms';
import type { Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';

import type { PageEvent } from 'src/app/shared/components/paginator/page-event';

/**
 * Shared list-page Clear / paginate / live-search helpers.
 *
 * Pair with `createListPageState` in `list-page-state.ts` for loading / error /
 * first-load skeleton / filter-aware empty copy.
 *
 * Intentionally tiny and opt-in: each list page still owns its FormGroup,
 * `loadHttpData`, and filter→API mapping. These helpers only centralize the
 * sequences that must stay identical everywhere — so one page cannot silently
 * forget `currentPage = 0` on Clear or sort.
 *
 * Do not use for shells that merely forward to a child list.
 */

/** Minimal host surface — page fields mutate in place. */
export type ListPagePagingHost = {
  searchForm: FormGroup;
  currentPage: number;
  pageSize: number;
  loadHttpData: (pageOverride?: number, perPageOverride?: number) => void;
};

/** Default debounce for live list search/filter reloads. */
export const LIST_SEARCH_LIVE_DEBOUNCE_MS = 300;

/**
 * Clear filters to defaults, jump to first page, reload.
 * Always pass a full defaults object (every form control key).
 * Uses `emitEvent: false` so a live `valueChanges` binder does not double-fetch.
 */
export function resetListSearchForm(
  host: Pick<ListPagePagingHost, 'searchForm' | 'currentPage' | 'loadHttpData'>,
  defaultFilters: object
): void {
  host.searchForm.reset({ ...defaultFilters }, { emitEvent: false });
  host.currentPage = 0;
  host.loadHttpData();
}

/**
 * Live-reload the list when any search/filter control changes (debounced).
 * Opt-in per page — add once in `ngOnInit` and keep the Subscription on the page:
 *
 * this.sub.add(bindListSearchFormLiveReload(this));
 *
 * Pair with a single Clear Search action (no manual Search button). Initial load
 * still belongs in `ngOnInit` via `loadHttpData()`; this binder skips the first
 * emission by not using `startWith`.
 */
export function bindListSearchFormLiveReload(
  host: Pick<ListPagePagingHost, 'searchForm' | 'currentPage' | 'loadHttpData'>,
  options?: { debounceMs?: number }
): Subscription {
  const debounceMs = options?.debounceMs ?? LIST_SEARCH_LIVE_DEBOUNCE_MS;
  return host.searchForm.valueChanges
    .pipe(
      debounceTime(debounceMs),
      distinctUntilChanged((prev, next) => stableFormValueKey(prev) === stableFormValueKey(next))
    )
    .subscribe(() => {
      host.currentPage = 0;
      host.loadHttpData();
    });
}

/** Stable compare key for form values (Dates → ISO date so identical picks don't re-fetch). */
function stableFormValueKey(value: unknown): string {
  return JSON.stringify(value, (_key, v) => {
    if (v instanceof Date && !Number.isNaN(v.getTime())) {
      return v.toISOString();
    }
    return v;
  });
}

/** Sync app-paginator PageEvent → host page state, then reload when either changes. */
export function onListPaginationChange(
  host: Pick<ListPagePagingHost, 'currentPage' | 'pageSize' | 'loadHttpData'>,
  event: PageEvent
): void {
  const { pageIndex, pageSize } = event;
  if (host.currentPage !== pageIndex || host.pageSize !== pageSize) {
    host.currentPage = pageIndex;
    host.pageSize = pageSize;
    host.loadHttpData();
  }
}
