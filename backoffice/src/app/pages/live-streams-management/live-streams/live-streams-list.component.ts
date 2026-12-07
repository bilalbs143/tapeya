import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { EMPTY, Observable, Subscription } from 'rxjs';
import { catchError } from 'rxjs/operators';

import {
  liveStreamPresenceEligible,
  liveStreamStatusLabel,
  matchControllerLink,
} from 'src/app/pages/tournaments-management/match-controller/live-stream.utils';
import { LiveStreamService, type LiveStreamListItem, type LiveStreamStatus } from 'src/app/services/live-stream.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import {
  bindListSearchFormLiveReload,
  onListPaginationChange,
  resetListSearchForm,
} from 'src/app/shared/functions/list-page-paging.function';
import {
  bindListPageLoads,
  createListPageState,
  listEmptyCopy,
  listFiltersActive,
} from 'src/app/shared/functions/list-page-state';
import { buildListParams, type SortLike } from 'src/app/shared/functions/list-params.function';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import {
  LiveStreamCreateDialogComponent,
  type LiveStreamCreateDialogResult,
} from './live-stream-create-dialog/live-stream-create-dialog.component';
import { LiveStreamManageDialogComponent } from './live-stream-manage-dialog/live-stream-manage-dialog.component';

const DEFAULT_FILTERS = {
  status: '',
  search: '',
  self_serve: '',
  provider: '',
} as const;
const ENTITY_PLURAL = 'live streams';

const DEFAULT_SORT: SortLike = { active: 'started_at', direction: 'desc' };

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'idle', label: 'Idle' },
  { value: 'starting', label: 'Starting' },
  { value: 'live', label: 'Live' },
  { value: 'ended', label: 'Ended' },
  { value: 'error', label: 'Error' },
];

const SELF_SERVE_OPTIONS = [
  { value: '', label: 'All Streams' },
  { value: '1', label: 'Self-Serve (Mobile) Only' },
  { value: '0', label: 'Admin-Created Only' },
];

const PROVIDER_LABELS: Record<string, string> = {
  external: 'External URL',
  youtube: 'YouTube RTMP',
};

const PROVIDER_OPTIONS = [
  { value: '', label: 'All Providers' },
  { value: 'external', label: 'External URL' },
  { value: 'youtube', label: 'YouTube RTMP' },
];

const LIVE_STREAM_DIALOG_OPTIONS = { widthSize: 'md' as const, disableClose: true };

/** Soft refresh interval so Watching stays roughly current without joining presence. */
const WATCHING_REFRESH_MS = 15_000;

@Component({
  selector: 'app-live-streams-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    TablerIconsModule,
    RouterLink,
    InputText,
    Select,
    TableModule,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './live-streams-list.component.html',
})
export class LiveStreamsListComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly streamApi = inject(LiveStreamService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);
  private watchingRefreshTimer: ReturnType<typeof setInterval> | null = null;

  public searchForm!: FormGroup;
  private readonly list = createListPageState<LiveStreamListItem>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly tableColumnCount = 11;
  public readonly statusOptions = STATUS_OPTIONS;
  public readonly selfServeOptions = SELF_SERVE_OPTIONS;
  public readonly providerOptions = PROVIDER_OPTIONS;
  public readonly emptyCell = EMPTY_CELL;
  public readonly matchControllerLink = matchControllerLink;

  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      status: [DEFAULT_FILTERS.status],
      search: [DEFAULT_FILTERS.search],
      self_serve: [DEFAULT_FILTERS.self_serve],
      provider: [DEFAULT_FILTERS.provider],
    });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    this.sub.add(bindListSearchFormLiveReload(this));
    this.loadHttpData();
    this.watchingRefreshTimer = setInterval(() => {
      if (!this.isLoading()) {
        this.loadHttpData(undefined, undefined, { silent: true });
      }
    }, WATCHING_REFRESH_MS);
  }

  public ngOnDestroy(): void {
    if (this.watchingRefreshTimer) {
      clearInterval(this.watchingRefreshTimer);
      this.watchingRefreshTimer = null;
    }
    this.sub.unsubscribe();
  }

  public get emptyCopy() {
    return listEmptyCopy(ENTITY_PLURAL, listFiltersActive(this.searchForm.getRawValue(), DEFAULT_FILTERS));
  }

  public resetSearchForm(): void {
    resetListSearchForm(this, DEFAULT_FILTERS);
  }

  public onPaginationChange(event: PageEvent): void {
    onListPaginationChange(this, event);
  }

  public onSort(event: SortMeta | SortMeta[] | null): void {
    const meta = Array.isArray(event) ? event[0] : event;
    if (!meta?.field) return;
    const direction: SortLike['direction'] = meta.order === 1 ? 'asc' : meta.order === -1 ? 'desc' : '';
    const next: SortLike = { active: meta.field, direction };
    if (this.sortState.active === next.active && this.sortState.direction === next.direction) {
      return;
    }
    this.sortState = next;
    this.currentPage = 0;
    this.loadHttpData();
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<LiveStreamCreateDialogComponent, LiveStreamCreateDialogResult>(
      LiveStreamCreateDialogComponent,
      {},
      (result) => {
        if (!result?.saved) {
          return;
        }

        this.loadHttpData();

        if (result.streamId) {
          this.openManageDialog({
            id: result.streamId,
            title: null,
            description: null,
            streaming_url: null,
            status: 'idle',
            provider: result.provider ?? 'youtube',
            match_id: null,
            started_at: null,
            watching_count: 0,
          });
        }
      },
      LIVE_STREAM_DIALOG_OPTIONS
    );
  }

  public openManageDialog(row: LiveStreamListItem): void {
    this.messageService.openDialog<LiveStreamManageDialogComponent, boolean>(
      LiveStreamManageDialogComponent,
      { stream: row },
      (mutated) => mutated && this.loadHttpData(),
      LIVE_STREAM_DIALOG_OPTIONS
    );
  }

  public statusLabel(status: LiveStreamStatus | null | undefined): string {
    return liveStreamStatusLabel(status);
  }

  public providerLabel(provider: string | null | undefined): string {
    if (!provider) {
      return this.emptyCell;
    }

    return PROVIDER_LABELS[provider] ?? provider;
  }

  public watchingDisplay(row: LiveStreamListItem): string {
    if (!liveStreamPresenceEligible(row.status)) {
      return this.emptyCell;
    }

    return String(row.watching_count ?? 0);
  }

  public loadHttpData(pageOverride?: number, perPageOverride?: number, options?: { silent?: boolean }): void {
    if (pageOverride !== undefined) this.currentPage = pageOverride;
    if (perPageOverride !== undefined) this.pageSize = perPageOverride;

    if (options?.silent) {
      this.sub.add(
        this.fetchList()
          .pipe(catchError(() => EMPTY))
          .subscribe((res) => {
            this.list.completeSuccess(res.data ?? [], res.meta?.total ?? 0);
          })
      );
      return;
    }

    this.reloadList();
  }

  private fetchList(): Observable<{ data?: LiveStreamListItem[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    const selfServe = (filters.self_serve as string)?.trim();
    const provider = (filters.provider as string)?.trim();

    const params = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {
        status: (filters.status as string)?.trim() || undefined,
        search: (filters.search as string)?.trim() || undefined,
      }),
      ...(selfServe ? { 'filter[self_serve]': selfServe } : {}),
      ...(provider ? { 'filter[provider]': provider } : {}),
    } as Record<string, string | number>;

    return this.streamApi.listStreams(params);
  }
}
