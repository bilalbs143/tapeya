import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import { LiveStreamService, type YoutubeStreamKey } from 'src/app/services/live-stream.service';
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

import { CreateYoutubeStreamKeyDialogComponent } from './create-youtube-stream-key-dialog/create-youtube-stream-key-dialog.component';
import { EditYoutubeStreamKeyDialogComponent } from './edit-youtube-stream-key-dialog/edit-youtube-stream-key-dialog.component';

const KEY_DIALOG_OPTIONS = { widthSize: 'sm' as const, disableClose: true };

const DEFAULT_FILTERS = {
  search: '',
  is_active: '',
  in_use: '',
} as const;
const ENTITY_PLURAL = 'stream keys';

const DEFAULT_SORT: SortLike = { active: 'id', direction: 'desc' };

const STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: '1', label: 'Active' },
  { value: '0', label: 'Inactive' },
];

const AVAILABILITY_OPTIONS = [
  { value: '', label: 'All' },
  { value: '0', label: 'Available' },
  { value: '1', label: 'In Use' },
];

@Component({
  selector: 'app-youtube-stream-keys-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    TableModule,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './youtube-stream-keys-list.component.html',
})
export class YoutubeStreamKeysListComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly streamApi = inject(LiveStreamService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<YoutubeStreamKey>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly tableColumnCount = 5;
  public readonly emptyCell = EMPTY_CELL;
  public readonly statusOptions = STATUS_OPTIONS;
  public readonly availabilityOptions = AVAILABILITY_OPTIONS;

  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      is_active: [DEFAULT_FILTERS.is_active],
      in_use: [DEFAULT_FILTERS.in_use],
    });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    this.sub.add(bindListSearchFormLiveReload(this));
    this.loadHttpData();
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public get emptyCopy() {
    if (!this.filtersActive) {
      return {
        noRecMessage: 'No Stream Keys Yet',
        noRecDescription: 'Create one key per encoder — configure OBS once, reuse across sessions.',
        noRecIcon: 'inbox',
        noRecActionLabel: 'Create Key' as string | null,
      };
    }
    return listEmptyCopy(ENTITY_PLURAL, true);
  }

  /** Empty-state action: clear filters when filtered, otherwise offer Create Key. */
  public onEmptyAction(): void {
    if (this.filtersActive) {
      this.resetSearchForm();
    } else {
      this.openCreateDialog();
    }
  }

  private get filtersActive(): boolean {
    return listFiltersActive(this.searchForm.getRawValue(), DEFAULT_FILTERS);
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

  public loadHttpData(pageOverride?: number, perPageOverride?: number): void {
    if (pageOverride !== undefined) this.currentPage = pageOverride;
    if (perPageOverride !== undefined) this.pageSize = perPageOverride;
    this.reloadList();
  }

  private fetchList(): Observable<{ data?: YoutubeStreamKey[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let params = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {}),
    } as Record<string, string | number>;

    if ((filters.search ?? '').trim() !== '') {
      params = { ...params, 'filter[search]': (filters.search as string).trim() };
    }
    if (filters.is_active === '0' || filters.is_active === '1') {
      params = { ...params, 'filter[is_active]': filters.is_active };
    }
    if (filters.in_use === '0' || filters.in_use === '1') {
      params = { ...params, 'filter[in_use]': filters.in_use };
    }

    return this.streamApi.listYoutubeStreamKeysPaged(params);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<CreateYoutubeStreamKeyDialogComponent, boolean>(
      CreateYoutubeStreamKeyDialogComponent,
      {},
      (saved) => saved && this.loadHttpData(),
      KEY_DIALOG_OPTIONS
    );
  }

  public openManageDialog(row: YoutubeStreamKey): void {
    this.messageService.openDialog<EditYoutubeStreamKeyDialogComponent, boolean>(
      EditYoutubeStreamKeyDialogComponent,
      { keyId: row.id },
      (mutated) => mutated && this.loadHttpData(),
      KEY_DIALOG_OPTIONS
    );
  }
}
