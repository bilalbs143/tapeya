import { AsyncPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { map, Observable, Subscription } from 'rxjs';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import { type PushNotificationLog, PushNotificationService } from 'src/app/services/push-notification.service';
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
import { buildListParams, type SortLike } from 'src/app/shared/functions/list-params.function';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import { SendNotificationDialogComponent } from './send-notification-dialog/send-notification-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
  status: '',
  triggered_by: '',
  target_type: '',
  created_after: null as Date | null,
  created_before: null as Date | null,
} as const;
const ENTITY_PLURAL = 'push notifications';

const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

@Component({
  selector: 'app-push-notifications',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    DatePipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    DatePicker,
    TableModule,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './push-notifications.component.html',
})
export class PushNotificationsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly pushService = inject(PushNotificationService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm!: FormGroup;
  private readonly list = createListPageState<PushNotificationLog>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 8;
  public statusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('push_notification_status')
    .pipe(map((opts) => [{ value: '', label: 'All Statuses' }, ...opts]));
  public triggeredByOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('push_triggered_by')
    .pipe(map((opts) => [{ value: '', label: 'All Sources' }, ...opts]));
  public targetTypeOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('push_target_type')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      status: [DEFAULT_FILTERS.status],
      triggered_by: [DEFAULT_FILTERS.triggered_by],
      target_type: [DEFAULT_FILTERS.target_type],
      created_after: [DEFAULT_FILTERS.created_after],
      created_before: [DEFAULT_FILTERS.created_before],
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

  public openSendDialog(): void {
    this.messageService.openDialog<SendNotificationDialogComponent, boolean>(
      SendNotificationDialogComponent,
      {},
      (sent) => {
        if (sent) {
          this.loadHttpData();
        }
      },
      { widthSize: 'md', disableClose: true }
    );
  }

  public deliverySummary(row: PushNotificationLog): string {
    if (row.status === 'queued' || row.status === 'processing') {
      return '—';
    }

    return `${row.success_count} / ${row.total_tokens} (${row.failure_count} failed)`;
  }

  public loadHttpData(pageOverride?: number, perPageOverride?: number): void {
    if (pageOverride !== undefined) this.currentPage = pageOverride;
    if (perPageOverride !== undefined) this.pageSize = perPageOverride;
    this.reloadList();
  }

  private fetchList(): Observable<{ data?: PushNotificationLog[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    const params = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {
        status: (filters.status as string)?.trim() || undefined,
        search: (filters.search as string)?.trim() || undefined,
        created_after: formatCalendarDate(filters.created_after) ?? undefined,
        created_before: formatCalendarDate(filters.created_before) ?? undefined,
      }),
    } as Record<string, unknown>;

    if ((filters.triggered_by ?? '').trim() !== '') {
      params['filter[triggered_by]'] = (filters.triggered_by as string).trim();
    }

    if ((filters.target_type ?? '').trim() !== '') {
      params['filter[target_type]'] = (filters.target_type as string).trim();
    }

    return this.pushService.getList(params);
  }
}
