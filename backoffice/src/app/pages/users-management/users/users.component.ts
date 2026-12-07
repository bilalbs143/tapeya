import { AsyncPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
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
import type { User, UserRole } from 'src/app/services/users.service';
import { UsersService } from 'src/app/services/users.service';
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

import { ManageUserDialogComponent, type ManageUserDialogResult } from './manage-user-dialog/manage-user-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
  status: '',
  created_after: null as Date | null,
  created_before: null as Date | null,
} as const;
const ENTITY_PLURAL = 'users';

const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

@Component({
  selector: 'app-users',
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
  templateUrl: './users.component.html',
})
export class UsersComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly usersService = inject(UsersService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public statusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('user_status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  public searchForm: FormGroup;
  private readonly list = createListPageState<User>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 11;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      status: [DEFAULT_FILTERS.status],
      created_after: [DEFAULT_FILTERS.created_after],
      created_before: [DEFAULT_FILTERS.created_before],
    });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public formatRoleNames(roles: UserRole[] | undefined): string {
    if (!roles?.length) return EMPTY_CELL;
    return roles.map((r) => r.name).join(', ');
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

  private fetchList(): Observable<{ data?: User[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    const requestParams = buildListParams(this.currentPage, this.pageSize, this.sortState, {
      search: (filters.search ?? '').trim(),
      status: filters.status ?? '',
      created_after: formatCalendarDate(filters.created_after) ?? undefined,
      created_before: formatCalendarDate(filters.created_before) ?? undefined,
    });
    return this.usersService.getList(requestParams);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageUserDialogComponent, ManageUserDialogResult>(
      ManageUserDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openEditDialog(user: User): void {
    this.messageService.openDialog<ManageUserDialogComponent, ManageUserDialogResult>(
      ManageUserDialogComponent,
      { mode: 'edit', user },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openDeleteDialog(user: User): void {
    this.sub.add(
      this.messageService
        .prompt(
          'Delete User?',
          `Delete ${user.name}? Their orders, posts, comments, and other activity will be permanently deleted too. This cannot be undone.`,
          { acceptText: 'Delete', rejectText: 'Cancel', danger: true }
        )
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.usersService.delete(user.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to delete user.'),
            });
          }
        })
    );
  }

  /** Revokes self-serve broadcasting access — ends any active broadcast and deletes its VOD. */
  public openBroadcastBanDialog(user: User): void {
    this.sub.add(
      this.messageService
        .prompt(
          'Ban Broadcaster?',
          `${user.name} will lose broadcast access and any active broadcast will be ended immediately. Continue?`,
          { acceptText: 'Ban', rejectText: 'Cancel', danger: true }
        )
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.usersService.banBroadcaster(user.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to revoke broadcast access.'),
            });
          }
        })
    );
  }
}
