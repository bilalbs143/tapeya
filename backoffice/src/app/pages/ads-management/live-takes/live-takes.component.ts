import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import type { LiveAdTake, LiveAdTakeMode, LiveAdTakeStatus } from 'src/app/services/ad/live-ad-take.service';
import { LiveAdTakeService } from 'src/app/services/ad/live-ad-take.service';
import { LiveStreamService, type LiveStreamListItem } from 'src/app/services/live-stream.service';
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
import { buildListParams } from 'src/app/shared/functions/list-params.function';
import { liveAdTakeModeLabel } from 'src/app/shared/functions/live-ad-take-mode.function';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

const DEFAULT_FILTERS = {
  status: 'live' as '' | LiveAdTakeStatus,
  mode: '' as '' | LiveAdTakeMode,
  stream_id: null as number | null,
};

const ENTITY_PLURAL = 'ad takes';

const STATUS_OPTIONS: { value: '' | LiveAdTakeStatus; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'live', label: 'Live' },
  { value: 'ended', label: 'Ended' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'draft', label: 'Draft' },
];

const MODE_OPTIONS: { value: '' | LiveAdTakeMode; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'break', label: 'Break / Mid-Roll' },
];

@Component({
  selector: 'app-live-ad-takes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ReactiveFormsModule, TablerIconsModule, Select, TableModule, CommonSharedModule, FormFieldComponent],
  templateUrl: './live-takes.component.html',
})
export class LiveAdTakesComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly takeService = inject(LiveAdTakeService);
  private readonly liveStreamService = inject(LiveStreamService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sub = new Subscription();

  public searchForm: FormGroup;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 8;
  public readonly statusOptions = STATUS_OPTIONS;
  public readonly modeOptions = MODE_OPTIONS;

  private readonly list = createListPageState<LiveAdTake>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly isLoading = this.list.isLoading;
  public readonly endingId = signal<number | null>(null);
  public readonly isEndingAll = signal(false);
  public readonly isLoadingStreams = signal(false);
  public readonly liveStreams = signal<LiveStreamListItem[]>([]);
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;

  public readonly streamSelectOptions = computed(() => [
    { label: 'All Streams', value: null as number | null },
    ...this.liveStreams().map((s) => ({
      label: `${s.title?.trim() || `Stream #${s.id}`} (#${s.id})`,
      value: s.id,
    })),
  ]);

  constructor() {
    this.searchForm = this.fb.group({
      status: [DEFAULT_FILTERS.status],
      mode: [DEFAULT_FILTERS.mode],
      stream_id: [DEFAULT_FILTERS.stream_id],
    });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    this.sub.add(bindListSearchFormLiveReload(this));
    this.loadStreams();
    this.loadHttpData();
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public get emptyCopy() {
    return listEmptyCopy(ENTITY_PLURAL, listFiltersActive(this.searchForm.getRawValue(), DEFAULT_FILTERS));
  }

  public modeLabel(mode: string | null | undefined): string {
    return liveAdTakeModeLabel(mode, this.emptyCell);
  }

  public statusLabel(status: string | null | undefined): string {
    return STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status ?? this.emptyCell;
  }

  public takeStreamsLabel(row: LiveAdTake): string {
    if (row.streams?.length) {
      return row.streams.map((s) => s.title?.trim() || `#${s.id}`).join(', ');
    }
    if (row.stream_ids?.length) {
      return row.stream_ids.map((id) => `#${id}`).join(', ');
    }
    return this.emptyCell;
  }

  /** First linked stream — used for the settings detail link. */
  public primaryStreamId(row: LiveAdTake): number | null {
    const fromStreams = row.streams?.[0]?.id;
    if (fromStreams != null && fromStreams > 0) return fromStreams;
    const fromIds = row.stream_ids?.[0];
    if (fromIds != null && fromIds > 0) return fromIds;
    return null;
  }

  public streamSettingsLink(row: LiveAdTake): string[] | null {
    const streamId = this.primaryStreamId(row);
    if (streamId == null) return null;
    return ['/live-streams-management/live-streams', String(streamId), 'settings'];
  }

  public resetSearchForm(): void {
    resetListSearchForm(this, DEFAULT_FILTERS);
  }

  public onPaginationChange(event: PageEvent): void {
    onListPaginationChange(this, event);
  }

  public loadHttpData(pageOverride?: number, perPageOverride?: number): void {
    if (pageOverride !== undefined) this.currentPage = pageOverride;
    if (perPageOverride !== undefined) this.pageSize = perPageOverride;
    this.reloadList();
  }

  private fetchList(): Observable<{ data?: LiveAdTake[]; meta?: { total?: number } }> {
    const filters = this.searchForm.getRawValue() as typeof DEFAULT_FILTERS;
    let params = {
      ...buildListParams(this.currentPage, this.pageSize, { active: 'started_at', direction: 'desc' }, {}),
    } as Record<string, unknown>;

    if ((filters.status ?? '').trim() !== '') {
      params = { ...params, 'filter[status]': filters.status };
    }
    if ((filters.mode ?? '').trim() !== '') {
      params = { ...params, 'filter[mode]': filters.mode };
    }
    if (filters.stream_id != null && Number(filters.stream_id) > 0) {
      params = { ...params, 'filter[stream_id]': Number(filters.stream_id) };
    }

    return this.takeService.getList(params);
  }

  private loadStreams(): void {
    this.isLoadingStreams.set(true);
    this.liveStreamService.listStreams({ per_page: 100, page: 1 }).subscribe({
      next: (res) => {
        this.liveStreams.set(res.data ?? []);
        this.isLoadingStreams.set(false);
      },
      error: () => {
        this.liveStreams.set([]);
        this.isLoadingStreams.set(false);
      },
    });
  }

  public endTake(row: LiveAdTake): void {
    if (row.status !== 'live') return;
    this.endingId.set(row.id);
    this.takeService.end(row.id).subscribe({
      next: () => {
        this.endingId.set(null);
        this.loadHttpData();
      },
      error: () => {
        this.endingId.set(null);
        this.messageService.error('Failed to end ad take.');
      },
    });
  }

  public endAll(): void {
    this.sub.add(
      this.messageService
        .prompt('End All Takes?', 'End every on-air ad take across all streams?', {
          acceptText: 'End All',
          rejectText: 'Cancel',
          danger: true,
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (!confirmed) return;
          this.isEndingAll.set(true);
          this.takeService.endAll({}).subscribe({
            next: () => {
              this.isEndingAll.set(false);
              this.currentPage = 0;
              this.loadHttpData();
            },
            error: () => {
              this.isEndingAll.set(false);
              this.messageService.error('Failed to end all ad takes.');
            },
          });
        })
    );
  }
}
