import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { map, Observable, Subscription } from 'rxjs';

import { ScheduleTournamentMatchDialogComponent } from '../tournament-detail/schedule-tournament-match-dialog/schedule-tournament-match-dialog.component';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import { TournamentMatchesService, type TournamentMatchRow } from 'src/app/services/tournament-matches.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EmptyDataMessageComponent } from 'src/app/shared/components/empty-data-message/empty-data-message.component';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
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
import { baseListParams, type SortLike } from 'src/app/shared/functions/list-params.function';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

const DEFAULT_FILTERS = {
  q: '',
  status: '',
  from_date: null as Date | null,
  live_today: false,
} as const;
const ENTITY_PLURAL = 'matches';

const DEFAULT_SORT: SortLike = { active: 'match_date', direction: 'asc' };

@Component({
  selector: 'app-tournament-matches',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    ReactiveFormsModule,
    RouterLink,
    TablerIconsModule,
    InputText,
    Select,
    DatePicker,
    ToggleSwitch,
    TableModule,
    CommonSharedModule,
    EmptyDataMessageComponent,
    FormFieldComponent,
  ],
  templateUrl: './tournament-matches.component.html',
})
export class TournamentMatchesComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly matchesApi = inject(TournamentMatchesService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();

  public readonly matchStatusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('match_status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  public searchForm = this.fb.group({
    q: [DEFAULT_FILTERS.q],
    status: [DEFAULT_FILTERS.status],
    from_date: [DEFAULT_FILTERS.from_date],
    live_today: [DEFAULT_FILTERS.live_today],
  });

  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 6;
  private readonly list = createListPageState<TournamentMatchRow>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  public tournamentId!: number;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;

  constructor() {
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    this.sub.add(bindListSearchFormLiveReload(this));
    const paramMap$ = this.route.parent?.paramMap ?? this.route.paramMap;
    paramMap$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('tournamentId');
      if (!id) {
        void this.router.navigate(['/tournaments-management/tournaments']);
        return;
      }
      this.tournamentId = Number(id);
      this.currentPage = 0;
      this.loadHttpData();
    });
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public openScheduleDialog(): void {
    this.messageService.openDialog<ScheduleTournamentMatchDialogComponent, boolean>(
      ScheduleTournamentMatchDialogComponent,
      { tournamentId: this.tournamentId, mode: 'create' },
      (saved) => saved && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openEditDialog(match: TournamentMatchRow): void {
    this.messageService.openDialog<ScheduleTournamentMatchDialogComponent, boolean>(
      ScheduleTournamentMatchDialogComponent,
      { tournamentId: this.tournamentId, mode: 'edit', match },
      (saved) => saved && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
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

  private fetchList(): Observable<{ data?: TournamentMatchRow[]; meta?: { total?: number } }> {
    const filters = this.searchForm.getRawValue();
    const { sort } = baseListParams(this.currentPage, this.pageSize, this.sortState);
    return this.matchesApi.getList(this.tournamentId, {
      page: this.currentPage + 1,
      per_page: this.pageSize,
      sort,
      q: (filters.q ?? '').trim() || undefined,
      status: filters.status || undefined,
      from_date: formatCalendarDate(filters.from_date) ?? undefined,
      live_today: filters.live_today || undefined,
    });
  }

  public get hasNoMatches(): boolean {
    return !this.isLoading() && !this.hasError() && this.totalRecords() === 0 && !this.hasActiveFilters();
  }

  public get hasFilterEmpty(): boolean {
    return !this.isLoading() && !this.hasError() && this.totalRecords() === 0 && this.hasActiveFilters();
  }

  private hasActiveFilters(): boolean {
    const filters = this.searchForm.getRawValue();
    return (
      (filters.q ?? '').trim() !== '' ||
      (filters.status ?? '') !== '' ||
      filters.from_date instanceof Date ||
      !!filters.live_today
    );
  }
}
