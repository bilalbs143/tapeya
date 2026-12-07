import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import { type Highlight, HighlightService } from 'src/app/services/highlight.service';
import { MessageService } from 'src/app/services/message.service';
import type { Tournament } from 'src/app/services/tournaments.service';
import { TournamentsService } from 'src/app/services/tournaments.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { TableImageComponent } from 'src/app/shared/components/table-image/table-image.component';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { formatCalendarDate } from 'src/app/shared/functions/date-contract';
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

import { ManageHighlightDialogComponent } from './manage-highlight-dialog/manage-highlight-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
  is_active: '',
  tournament_id: '',
  created_after: null as Date | null,
  created_before: null as Date | null,
} as const;
const ENTITY_PLURAL = 'highlights';

const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

@Component({
  selector: 'app-highlights',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    DatePicker,
    TableModule,
    TableImageComponent,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './highlights.component.html',
})
export class HighlightsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly highlightService = inject(HighlightService);
  private readonly tournamentsService = inject(TournamentsService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public readonly activeFilterOptions = [
    { value: '', label: 'All' },
    { value: 'yes', label: 'Active' },
    { value: 'no', label: 'Inactive' },
  ];

  public tournamentFilterOptions: { value: string; label: string }[] = [{ value: '', label: 'All' }];

  public searchForm: FormGroup;
  private readonly list = createListPageState<Highlight>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly tableColumnCount = 9;
  public readonly emptyCell = EMPTY_CELL;

  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      is_active: [DEFAULT_FILTERS.is_active],
      tournament_id: [DEFAULT_FILTERS.tournament_id],
      created_after: [DEFAULT_FILTERS.created_after],
      created_before: [DEFAULT_FILTERS.created_before],
    });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    this.sub.add(bindListSearchFormLiveReload(this));
    this.loadTournaments();
    this.loadHttpData();
  }

  private loadTournaments(): void {
    this.tournamentsService.getList({ all: true, sort: 'tournament_name' }).subscribe({
      next: (res) => {
        const tournaments = res.data ?? [];
        this.tournamentFilterOptions = [
          { value: '', label: 'All' },
          ...tournaments.map((t: Tournament) => ({ value: String(t.id), label: t.tournament_name })),
        ];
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

  private fetchList(): Observable<{ data?: Highlight[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let requestParams = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {
        search: filters.search ?? '',
        created_after: formatCalendarDate(filters.created_after) ?? undefined,
        created_before: formatCalendarDate(filters.created_before) ?? undefined,
      }),
    } as Record<string, unknown>;
    const isActiveFilter = this.mapYesNo(filters.is_active);
    if (isActiveFilter !== null) requestParams = { ...requestParams, 'filter[is_active]': isActiveFilter };
    if ((filters.tournament_id ?? '') !== '') {
      requestParams = { ...requestParams, 'filter[tournament_id]': filters.tournament_id };
    }
    return this.highlightService.getList(requestParams);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageHighlightDialogComponent, boolean>(
      ManageHighlightDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openEditDialog(item: Highlight): void {
    this.messageService.openDialog<ManageHighlightDialogComponent, boolean>(
      ManageHighlightDialogComponent,
      { mode: 'edit', highlight: item },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openDeleteDialog(item: Highlight): void {
    this.sub.add(
      this.messageService
        .prompt('Delete Highlight?', `Are you sure you want to delete"${item.title}"?`, {
          acceptText: 'Delete',
          rejectText: 'Cancel',
          danger: true,
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.highlightService.delete(item.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to delete highlight.'),
            });
          }
        })
    );
  }
}
