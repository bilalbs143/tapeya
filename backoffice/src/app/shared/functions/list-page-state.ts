import { DestroyRef, computed, signal, type Signal, type WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, Subject, catchError, switchMap, tap } from 'rxjs';

/**
 * Shared list-page load / empty / error state.
 *
 * Pages still own FormGroup, API params, and dialogs. This composable owns the
 * signals that must stay consistent: loading, first-load skeleton vs refetch bar,
 * hasError + retry, and filter-aware empty copy.
 *
 * Prefer `bindListPageLoads` (or `injectListPage`) so rapid sort/page/filter
 * changes cancel in-flight requests via `switchMap`.
 */

export type ListEmptyCopy = {
  noRecMessage: string;
  noRecDescription: string;
  noRecIcon: string;
  noRecActionLabel: string | null;
};

export type ListPageState<T> = {
  rows: WritableSignal<T[]>;
  totalRecords: WritableSignal<number>;
  isLoading: WritableSignal<boolean>;
  hasError: WritableSignal<boolean>;
  hasLoadedOnce: WritableSignal<boolean>;
  /** True first load only — show `app-table-skeleton`. */
  showSkeleton: Signal<boolean>;
  /** True on refetch — keep table visible with `app-table-wrapper [loading]`. */
  showRefetchBar: Signal<boolean>;
  beginLoad: () => void;
  completeSuccess: (data: T[], total: number) => void;
  completeError: () => void;
};

export function createListPageState<T>(): ListPageState<T> {
  const rows = signal<T[]>([]);
  const totalRecords = signal(0);
  const isLoading = signal(false);
  const hasError = signal(false);
  const hasLoadedOnce = signal(false);

  const showSkeleton = computed(() => isLoading() && !hasLoadedOnce());
  const showRefetchBar = computed(() => isLoading() && hasLoadedOnce());

  return {
    rows,
    totalRecords,
    isLoading,
    hasError,
    hasLoadedOnce,
    showSkeleton,
    showRefetchBar,
    beginLoad(): void {
      isLoading.set(true);
      hasError.set(false);
    },
    completeSuccess(data: T[], total: number): void {
      rows.set(data);
      totalRecords.set(total);
      isLoading.set(false);
      hasError.set(false);
      hasLoadedOnce.set(true);
    },
    completeError(): void {
      isLoading.set(false);
      hasError.set(true);
    },
  };
}

/** True when any control differs from the page's DEFAULT_FILTERS. */
export function listFiltersActive(formValue: Record<string, unknown>, defaults: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(defaults), ...Object.keys(formValue)]);
  for (const key of keys) {
    if (normalizeFilterValue(formValue[key]) !== normalizeFilterValue(defaults[key])) {
      return true;
    }
  }
  return false;
}

function normalizeFilterValue(value: unknown): string {
  if (value == null) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return JSON.stringify(value.map((v) => normalizeFilterValue(v)));
  }
  return JSON.stringify(value);
}

export type ListPageLoadResult<T> = {
  data?: T[];
  meta?: { total?: number };
};

/**
 * Wire list loads through a single Subject + `switchMap` so stale responses
 * cannot overwrite newer ones. Returns `reload()` — call it from `loadHttpData`,
 * pagination, sort, and filter binders. Do not toast on error (interceptor does).
 */
export function bindListPageLoads<T>(
  list: ListPageState<T>,
  fetch: () => Observable<ListPageLoadResult<T>>,
  destroyRef: DestroyRef
): () => void {
  const reload$ = new Subject<void>();
  reload$
    .pipe(
      tap(() => list.beginLoad()),
      switchMap(() =>
        fetch().pipe(
          catchError(() => {
            list.completeError();
            return EMPTY;
          })
        )
      ),
      takeUntilDestroyed(destroyRef)
    )
    .subscribe((res) => {
      list.completeSuccess(res.data ?? [], res.meta?.total ?? res.data?.length ?? 0);
    });
  return () => reload$.next();
}

/**
 * Paginator empty-state props.
 * Filter-active → “match your filters” + Clear Search; else true-empty copy.
 */
export function listEmptyCopy(entityPlural: string, filtersActive: boolean): ListEmptyCopy {
  if (filtersActive) {
    return {
      noRecMessage: `No ${entityPlural} match your filters`,
      noRecDescription: 'Try adjusting your filters or search terms.',
      noRecIcon: 'search-off',
      noRecActionLabel: 'Clear Search',
    };
  }
  return {
    noRecMessage: `No ${entityPlural} yet`,
    noRecDescription: '',
    noRecIcon: 'inbox',
    noRecActionLabel: null,
  };
}
