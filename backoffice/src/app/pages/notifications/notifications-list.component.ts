import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, FormGroup } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';
import { tap } from 'rxjs/operators';

import { MessageService } from 'src/app/services/message.service';
import type { Notification } from 'src/app/services/notifications.service';
import { NotificationsService } from 'src/app/services/notifications.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import {
  adminNotificationTypeLabel,
  ADMIN_NOTIFICATION_TYPE_OPTIONS,
  AdminNotificationType,
} from 'src/app/shared/constants/notification.constants';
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

const DEFAULT_FILTERS = {
  search: '',
  type: '',
  read: '',
  created_after: null as Date | null,
  created_before: null as Date | null,
} as const;
const ENTITY_PLURAL = 'notifications';

const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

const READ_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: '0', label: 'Unread' },
  { value: '1', label: 'Read' },
];

@Component({
  selector: 'app-notifications-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    TablerIconsModule,
    InputText,
    Select,
    DatePicker,
    TableModule,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './notifications-list.component.html',
})
export class NotificationsListComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly notificationsService = inject(NotificationsService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<Notification>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 6;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };
  public unreadCount = 0;

  public readonly AdminNotificationType = AdminNotificationType;
  public readonly typeOptions = ADMIN_NOTIFICATION_TYPE_OPTIONS;
  public readonly readOptions = READ_OPTIONS;

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      type: [DEFAULT_FILTERS.type],
      read: [DEFAULT_FILTERS.read],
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

  public loadHttpData(pageOverride?: number, perPageOverride?: number): void {
    if (pageOverride !== undefined) this.currentPage = pageOverride;
    if (perPageOverride !== undefined) this.pageSize = perPageOverride;
    this.reloadList();
  }

  private fetchList(): Observable<{ data?: Notification[]; meta?: { total?: number; unread_count?: number } }> {
    const filters = this.searchForm.value;
    const params = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {}),
    } as Record<string, unknown>;
    if ((filters.search ?? '').trim() !== '') {
      params['filter[search]'] = (filters.search as string).trim();
    }
    if ((filters.type ?? '').trim() !== '') {
      params['filter[type]'] = (filters.type as string).trim();
    }
    if ((filters.read ?? '').trim() !== '') {
      params['filter[read]'] = (filters.read as string).trim();
    }
    if (filters.created_after) {
      params['filter[created_after]'] = formatCalendarDate(filters.created_after) ?? undefined;
    }
    if (filters.created_before) {
      params['filter[created_before]'] = formatCalendarDate(filters.created_before) ?? undefined;
    }
    return this.notificationsService.getList(params).pipe(
      tap((res) => {
        this.unreadCount = res.meta?.unread_count ?? 0;
      })
    );
  }

  public typeLabel(type: string | null): string {
    if (!type) return this.emptyCell;
    return adminNotificationTypeLabel(type) || this.emptyCell;
  }

  public messageText(notification: Notification): string {
    return notification.data?.message ?? this.emptyCell;
  }

  public markAsRead(notification: Notification): void {
    if (notification.read_at) return;
    this.notificationsService.markAsRead(notification.id).subscribe({
      next: () => {
        this.messageService.success('Marked as read.');
        this.loadHttpData();
      },
      error: () => this.messageService.error('Failed to mark as read.'),
    });
  }

  public markAllAsRead(): void {
    if (this.unreadCount === 0) return;
    this.notificationsService.markAllAsRead().subscribe({
      next: () => {
        this.messageService.success('All notifications marked as read.');
        this.loadHttpData();
      },
      error: () => this.messageService.error('Failed to mark all as read.'),
    });
  }

  public deleteAll(): void {
    if (this.totalRecords() === 0) return;
    this.sub.add(
      this.messageService
        .prompt('Delete All Notifications?', 'Are you sure you want to delete all notifications? This cannot be undone.', {
          acceptText: 'Delete',
          rejectText: 'Cancel',
          danger: true,
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (!confirmed) return;
          this.notificationsService.flush().subscribe({
            next: () => {
              this.messageService.success('All notifications have been deleted.');
              this.loadHttpData();
            },
            error: () => this.messageService.error('Failed to delete notifications.'),
          });
        })
    );
  }
}
