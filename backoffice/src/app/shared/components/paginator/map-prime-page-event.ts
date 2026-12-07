import type { PaginatorState } from 'primeng/paginator';

import type { PageEvent } from './page-event';

/** Map PrimeNG paginator state → stable Material-shaped PageEvent. */
export function mapPrimePageEvent(
  event: PaginatorState,
  length: number,
  fallbackPageSize: number,
  previousPageIndex: number
): PageEvent {
  const rows = event.rows ?? fallbackPageSize;
  const first = event.first ?? 0;
  const pageIndex = event.page ?? Math.floor(first / Math.max(rows, 1));
  return {
    pageIndex,
    pageSize: rows,
    length,
    previousPageIndex,
  };
}
