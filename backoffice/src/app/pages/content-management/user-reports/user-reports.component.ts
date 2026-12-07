import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import { MessageService } from 'src/app/services/message.service';
import type { UserReport, UserReportReason, UserReportSource, UserReportStatus } from 'src/app/services/user-report.service';
import { UserReportService } from 'src/app/services/user-report.service';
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

import { ManageUserReportDialogComponent } from './manage-user-report-dialog/manage-user-report-dialog.component';

const DEFAULT_FILTERS = {
  status: '',
  source: '',
} as const;
const ENTITY_PLURAL = 'user reports';

const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

const REPORT_STATUS_OPTIONS: { value: '' | UserReportStatus; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'actioned', label: 'Actioned' },
];

const SOURCE_OPTIONS: { value: '' | UserReportSource; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'report', label: 'Report' },
  { value: 'block', label: 'Block' },
];

const REASON_LABELS: Record<UserReportReason, string> = {
  spam: 'Spam',
  harassment: 'Harassment',
  inappropriate: 'Inappropriate Content',
  violence: 'Violence',
  copyright: 'Copyright',
  other: 'Other',
};

const STATUS_LABELS: Record<UserReportStatus, string> = {
  open: 'Open',
  reviewed: 'Reviewed',
  dismissed: 'Dismissed',
  actioned: 'Actioned',
};

@Component({
  selector: 'app-user-reports',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ReactiveFormsModule, TablerIconsModule, Select, TableModule, CommonSharedModule, FormFieldComponent],
  templateUrl: './user-reports.component.html',
})
export class UserReportsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly userReportService = inject(UserReportService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<UserReport>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 8;
  public readonly statusOptions = REPORT_STATUS_OPTIONS;
  public readonly sourceOptions = SOURCE_OPTIONS;

  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      status: [DEFAULT_FILTERS.status],
      source: [DEFAULT_FILTERS.source],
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

  private fetchList(): Observable<{ data?: UserReport[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    const params = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {
        status: filters.status ?? '',
      }),
    } as Record<string, unknown>;
    if ((filters.source ?? '') !== '') {
      params['filter[source]'] = filters.source;
    }
    return this.userReportService.getList(params);
  }

  public reasonLabel(reason: UserReportReason | null | undefined): string {
    if (!reason) return this.emptyCell;
    return REASON_LABELS[reason] ?? reason;
  }

  public statusLabel(status: UserReportStatus | null | undefined): string {
    if (!status) return this.emptyCell;
    return STATUS_LABELS[status] ?? status;
  }

  public personLabel(person: UserReport['reporter']): string {
    if (!person) return this.emptyCell;
    return person.nickname || person.name || this.emptyCell;
  }

  public openUpdateDialog(item: UserReport): void {
    this.messageService.openDialog<ManageUserReportDialogComponent, boolean>(
      ManageUserReportDialogComponent,
      { report: item },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }
}
