import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { map, Observable, Subscription } from 'rxjs';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import { QuickMatchesService, type QuickMatchRow } from 'src/app/services/quick-matches.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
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
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import { QuickMatchDetailDialogComponent } from './quick-match-detail-dialog/quick-match-detail-dialog.component';

const DEFAULT_FILTERS = {
  q: '',
  status: '',
  from_date: null as Date | null,
  to_date: null as Date | null,
} as const;
const ENTITY_PLURAL = 'quick matches';

@Component({
  selector: 'app-quick-matches-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    DatePicker,
    TableModule,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './quick-matches-list.component.html',
})
export class QuickMatchesListComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly quickMatches = inject(QuickMatchesService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<QuickMatchRow>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 7;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;

  public readonly matchStatusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('match_status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  constructor() {
    this.searchForm = this.fb.group({
      q: [DEFAULT_FILTERS.q],
      status: [DEFAULT_FILTERS.status],
      from_date: [DEFAULT_FILTERS.from_date],
      to_date: [DEFAULT_FILTERS.to_date],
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

  public loadHttpData(): void {
    this.reloadList();
  }

  private fetchList(): Observable<{ data?: QuickMatchRow[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    return this.quickMatches.getList({
      page: this.currentPage + 1,
      per_page: this.pageSize,
      status: filters.status || undefined,
      q: (filters.q ?? '').trim() || undefined,
      from_date: formatCalendarDate(filters.from_date) ?? undefined,
      to_date: formatCalendarDate(filters.to_date) ?? undefined,
    });
  }

  public teamsLabel(row: QuickMatchRow): string {
    return `${row.home_team?.name ?? 'Home'} vs ${row.away_team?.name ?? 'Away'}`;
  }

  public openDetail(row: QuickMatchRow): void {
    this.messageService.openDialog<QuickMatchDetailDialogComponent, boolean>(
      QuickMatchDetailDialogComponent,
      { matchId: row.id },
      (changed) => {
        if (changed) this.loadHttpData();
      },
      { widthSize: 'md', disableClose: true }
    );
  }

  public cancelMatch(row: QuickMatchRow): void {
    if (row.status === 'completed' || row.status === 'cancelled') return;
    this.messageService.openPromptDialog(
      'Cancel Quick Match?',
      'This cancels the match for abuse or safety. Teams and players are kept.',
      'Cancel Match',
      'Keep',
      () => this.quickMatches.cancel(row.id),
      row,
      () => this.loadHttpData()
    );
  }
}
