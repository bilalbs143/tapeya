import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import type { DramaEpisode } from 'src/app/services/drama-episode.service';
import { DramaEpisodeService } from 'src/app/services/drama-episode.service';
import type { DramaSerial } from 'src/app/services/drama-serial.service';
import { DramaSerialService } from 'src/app/services/drama-serial.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { TableImageComponent } from 'src/app/shared/components/table-image/table-image.component';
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

import { BulkImportDramaEpisodesDialogComponent } from './bulk-import-drama-episodes-dialog/bulk-import-drama-episodes-dialog.component';
import { ManageDramaEpisodeDialogComponent } from './manage-drama-episode-dialog/manage-drama-episode-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
  is_active: '',
  drama_serial_id: '',
} as const;
const ENTITY_PLURAL = 'episodes';

const DEFAULT_SORT: SortLike = { active: 'episode_number', direction: 'asc' };

const ACTIVE_FILTER_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'yes', label: 'Active' },
  { value: 'no', label: 'Inactive' },
] as const;

@Component({
  selector: 'app-drama-episodes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    TableModule,
    TableImageComponent,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './drama-episodes.component.html',
})
export class DramaEpisodesComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly episodeService = inject(DramaEpisodeService);
  private readonly serialService = inject(DramaSerialService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public readonly serials = signal<DramaSerial[]>([]);
  public readonly serialFilterOptions = computed(() => [
    { value: '', label: 'All' },
    ...this.serials().map((s) => ({ value: String(s.id), label: s.title })),
  ]);

  public searchForm: FormGroup;
  private readonly list = createListPageState<DramaEpisode>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly tableColumnCount = 9;
  public readonly emptyCell = EMPTY_CELL;
  public readonly activeFilterOptions = [...ACTIVE_FILTER_OPTIONS];
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      is_active: [DEFAULT_FILTERS.is_active],
      drama_serial_id: [DEFAULT_FILTERS.drama_serial_id],
    });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    const serialId = this.route.snapshot.queryParamMap.get('drama_serial_id');
    if (serialId) {
      this.searchForm.patchValue({ drama_serial_id: serialId }, { emitEvent: false });
    }
    this.sub.add(bindListSearchFormLiveReload(this));
    this.loadSerials();
    this.loadHttpData();
  }

  private loadSerials(): void {
    this.serialService.getList({ all: true, sort: 'title' }).subscribe({
      next: (res) => {
        this.serials.set(res.data ?? []);
      },
    });
  }

  public ngOnDestroy(): void {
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

  private mapYesNo(value: string | undefined): string | null {
    if (value === 'yes') return '1';
    if (value === 'no') return '0';
    return null;
  }

  public loadHttpData(pageOverride?: number, perPageOverride?: number): void {
    if (pageOverride !== undefined) this.currentPage = pageOverride;
    if (perPageOverride !== undefined) this.pageSize = perPageOverride;
    this.reloadList();
  }

  private fetchList(): Observable<{ data?: DramaEpisode[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let requestParams = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {
        search: filters.search ?? '',
      }),
    } as Record<string, unknown>;
    const isActiveFilter = this.mapYesNo(filters.is_active);
    if (isActiveFilter !== null) requestParams = { ...requestParams, 'filter[is_active]': isActiveFilter };
    if ((filters.drama_serial_id ?? '') !== '') {
      requestParams = { ...requestParams, 'filter[drama_serial_id]': filters.drama_serial_id };
    }
    return this.episodeService.getList(requestParams);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageDramaEpisodeDialogComponent, boolean>(
      ManageDramaEpisodeDialogComponent,
      { mode: 'create', serials: this.serials() },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openBulkImportDialog(): void {
    const preferred = this.searchForm.value.drama_serial_id;
    this.messageService.openDialog<BulkImportDramaEpisodesDialogComponent, boolean>(
      BulkImportDramaEpisodesDialogComponent,
      {
        serials: this.serials(),
        preferredSerialId: preferred !== '' && preferred != null ? Number(preferred) : null,
      },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openEditDialog(item: DramaEpisode): void {
    this.messageService.openDialog<ManageDramaEpisodeDialogComponent, boolean>(
      ManageDramaEpisodeDialogComponent,
      { mode: 'edit', episode: item, serials: this.serials() },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openDeleteDialog(item: DramaEpisode): void {
    this.sub.add(
      this.messageService
        .prompt('Delete Episode?', `Delete"${item.title}"?`, { acceptText: 'Delete', rejectText: 'Cancel', danger: true })
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.episodeService.delete(item.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to delete episode.'),
            });
          }
        })
    );
  }
}
