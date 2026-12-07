/**
 * Stable paging event for list pages (Material PageEvent shape).
 * Kept local so pages do not import `@angular/material/paginator`.
 */
export interface PageEvent {
  /** Zero-based page index. */
  pageIndex: number;
  /** Rows per page. */
  pageSize: number;
  /** Total row count. */
  length: number;
  /** Previous page index when known. */
  previousPageIndex?: number;
}
