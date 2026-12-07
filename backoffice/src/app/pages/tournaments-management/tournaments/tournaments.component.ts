import { AsyncPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { map, Observable, Subscription } from 'rxjs';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import { TournamentsService, type Tournament } from 'src/app/services/tournaments.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { cityCountryLine } from 'src/app/shared/functions/display.helper';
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

import { ManageTournamentDialogComponent } from './manage-tournament-dialog/manage-tournament-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
  status: '',
  schedule_window: '',
  tournament_type: '',
} as const;
const ENTITY_PLURAL = 'tournaments';

const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

@Component({
  selector: 'app-tournaments',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    DatePipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    TableModule,
    CommonSharedModule,
    FormFieldComponent,
    RouterLink,
  ],
  templateUrl: './tournaments.component.html',
})
export class TournamentsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly tournamentsService = inject(TournamentsService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<Tournament>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 12;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  public statusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  public tournamentScheduleWindowOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('tournament_schedule_window')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  public tournamentTypeOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('tournament_type')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      status: [DEFAULT_FILTERS.status],
      schedule_window: [DEFAULT_FILTERS.schedule_window],
      tournament_type: [DEFAULT_FILTERS.tournament_type],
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

  public loadHttpData(pageOverride?: number, perPageOverride?: number): void {
    if (pageOverride !== undefined) this.currentPage = pageOverride;
    if (perPageOverride !== undefined) this.pageSize = perPageOverride;
    this.reloadList();
  }

  private fetchList(): Observable<{ data?: Tournament[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    const baseParams = buildListParams(this.currentPage, this.pageSize, this.sortState, {
      status: filters.status ?? '',
      schedule_window: filters.schedule_window ?? '',
      search: (filters.search ?? '').trim(),
    });
    const requestParams: Record<string, unknown> = { ...baseParams };
    if (filters.tournament_type) requestParams['filter[tournament_type]'] = filters.tournament_type;
    return this.tournamentsService.getList(requestParams);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageTournamentDialogComponent, boolean>(
      ManageTournamentDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openEditDialog(item: Tournament): void {
    this.messageService.openDialog<ManageTournamentDialogComponent, boolean>(
      ManageTournamentDialogComponent,
      { mode: 'edit', tournament: item },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openDeleteDialog(item: Tournament): void {
    this.sub.add(
      this.messageService
        .prompt(
          'Delete Tournament?',
          `Delete"${item.tournament_name}"? Its matches, interest campaigns, and submissions will be deleted too. This cannot be undone.`,
          { acceptText: 'Delete', rejectText: 'Cancel', danger: true }
        )
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.tournamentsService.delete(item.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to delete tournament.'),
            });
          }
        })
    );
  }

  public cityCountryLine(item: Tournament): string {
    return cityCountryLine(item.city, item.country);
  }
}
