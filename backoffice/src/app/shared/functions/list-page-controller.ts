import { DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup } from '@angular/forms';
import type { SortMeta } from 'primeng/api';
import { EMPTY, Observable, Subject, catchError, debounceTime, distinctUntilChanged, filter, switchMap, take, tap } from 'rxjs';

import { MessageService } from 'src/app/services/message.service';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { LIST_SEARCH_LIVE_DEBOUNCE_MS } from 'src/app/shared/functions/list-page-paging.function';
import { createListPageState, listEmptyCopy, listFiltersActive } from 'src/app/shared/functions/list-page-state';
import { buildListParams, type SortLike } from 'src/app/shared/functions/list-params.function';

export type ListPageLoadResult<T> = {
  data?: T[];
  meta?: { total?: number };
};

export type ListPageControllerConfig<T> = {
  entityPlural: string;
  defaultFilters: Record<string, unknown>;
  defaultSort: SortLike;
  /** Build filter[...] (and related) query params from the search form raw value. */
  toFilterParams: (raw: Record<string, unknown>) => Record<string, unknown>;
  load: (params: Record<string, unknown>) => Observable<ListPageLoadResult<T>>;
  debounceMs?: number;
};

/**
 * Injectable list-page controller: paging, sort, filters, cancellation, empty copy.
 * Pilot pages (brands / categories) own dialogs + domain mapping only.
 */
export function injectListPage<T>(config: ListPageControllerConfig<T>) {
  const fb = inject(FormBuilder);
  const paginatorConfig = inject(PAGINATOR_CONFIG);
  const destroyRef = inject(DestroyRef);
  const messages = inject(MessageService);
  const list = createListPageState<T>();

  const searchForm: FormGroup = fb.group(
    Object.fromEntries(Object.entries(config.defaultFilters).map(([key, value]) => [key, [value]]))
  );

  const currentPage = signal(0);
  const pageSize = signal(paginatorConfig.pageSize);
  const sortState = signal<SortLike>({ ...config.defaultSort });
  const reload$ = new Subject<void>();
  /** Form raw value as a signal so empty-copy recomputes when filters change. */
  const filterSnapshot = signal<Record<string, unknown>>({ ...config.defaultFilters });

  const emptyCopy = computed(() =>
    listEmptyCopy(config.entityPlural, listFiltersActive(filterSnapshot(), config.defaultFilters))
  );

  const buildParams = (): Record<string, unknown> => {
    const base = buildListParams(currentPage(), pageSize(), sortState(), {}) as unknown as Record<string, unknown>;
    return { ...base, ...config.toFilterParams(searchForm.getRawValue() as Record<string, unknown>) };
  };

  reload$
    .pipe(
      tap(() => list.beginLoad()),
      switchMap(() =>
        config.load(buildParams()).pipe(
          catchError(() => {
            list.completeError();
            // Global error interceptor already toasts.
            return EMPTY;
          })
        )
      ),
      takeUntilDestroyed(destroyRef)
    )
    .subscribe((res) => {
      list.completeSuccess(res.data ?? [], res.meta?.total ?? res.data?.length ?? 0);
    });

  searchForm.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe((raw) => {
    filterSnapshot.set({ ...(raw as Record<string, unknown>) });
  });

  searchForm.valueChanges
    .pipe(
      debounceTime(config.debounceMs ?? LIST_SEARCH_LIVE_DEBOUNCE_MS),
      distinctUntilChanged((a, b) => stableFormValueKey(a) === stableFormValueKey(b)),
      takeUntilDestroyed(destroyRef)
    )
    .subscribe(() => {
      currentPage.set(0);
      reload$.next();
    });

  const loadHttpData = (): void => {
    reload$.next();
  };

  const resetSearchForm = (): void => {
    searchForm.reset({ ...config.defaultFilters }, { emitEvent: false });
    filterSnapshot.set({ ...config.defaultFilters });
    currentPage.set(0);
    loadHttpData();
  };

  const onPaginationChange = (event: PageEvent): void => {
    if (currentPage() !== event.pageIndex || pageSize() !== event.pageSize) {
      currentPage.set(event.pageIndex);
      pageSize.set(event.pageSize);
      loadHttpData();
    }
  };

  const onSort = (event: SortMeta | SortMeta[] | null): void => {
    const meta = Array.isArray(event) ? event[0] : event;
    if (!meta?.field) return;
    const direction: SortLike['direction'] = meta.order === 1 ? 'asc' : meta.order === -1 ? 'desc' : '';
    const next: SortLike = { active: meta.field, direction };
    const prev = sortState();
    if (prev.active === next.active && prev.direction === next.direction) {
      return;
    }
    sortState.set(next);
    currentPage.set(0);
    loadHttpData();
  };

  const confirmDelete = (opts: { title: string; message: string; delete$: Observable<unknown> }): void => {
    // take(1) — not takeUntilDestroyed — so we don't tear down before onClose emits.
    messages
      .prompt(opts.title, opts.message, { acceptText: 'Delete', rejectText: 'Cancel', danger: true })
      .afterClosed()
      .pipe(
        take(1),
        filter((confirmed): confirmed is true => confirmed === true),
        switchMap(() => opts.delete$.pipe(catchError(() => EMPTY)))
      )
      .subscribe(() => {
        if (list.rows().length <= 1 && currentPage() > 0) {
          currentPage.update((page) => page - 1);
        }
        loadHttpData();
      });
  };

  return {
    searchForm,
    rows: list.rows,
    totalRecords: list.totalRecords,
    isLoading: list.isLoading,
    hasError: list.hasError,
    showSkeleton: list.showSkeleton,
    showRefetchBar: list.showRefetchBar,
    emptyCopy,
    currentPage,
    pageSize,
    sortState,
    loadHttpData,
    resetSearchForm,
    onPaginationChange,
    onSort,
    confirmDelete,
  };
}

function stableFormValueKey(value: unknown): string {
  return JSON.stringify(value, (_key, v) => {
    if (v instanceof Date && !Number.isNaN(v.getTime())) {
      return v.toISOString();
    }
    return v;
  });
}
