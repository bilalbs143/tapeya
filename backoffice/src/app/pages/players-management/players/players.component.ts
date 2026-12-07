import { AsyncPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import { formatDistanceToNowStrict } from 'date-fns';
import type { SortMeta } from 'primeng/api';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { map, Observable, Subscription } from 'rxjs';

import { EnumsService } from 'src/app/services/enums.service';
import type { EnumOption } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import { PlayersService } from 'src/app/services/players.service';
import type { User } from 'src/app/services/users.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { formatCalendarDate } from 'src/app/shared/functions/date-contract';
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

import { ensureFakePlayersCached, isFakePlayer, type PlayerListRow } from './fake-players.util';
import { ImportPlayersCsvDialogComponent } from './import-players-csv-dialog/import-players-csv-dialog.component';
import {
  ManagePlayerDialogComponent,
  type ManagePlayerDialogResult,
} from './manage-player-dialog/manage-player-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
  status: '',
  active_platform: '',
  inactive_days: '',
  created_after: null as Date | null,
  created_before: null as Date | null,
} as const;
const ENTITY_PLURAL = 'players';

const DEFAULT_SORT: SortLike = { active: 'id', direction: 'desc' };

/** Unlock real-only list: /players-management/players?q=tapeya-players */
const REAL_PLAYERS_QUERY = 'tapeya-players';

@Component({
  selector: 'app-players',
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
  templateUrl: './players.component.html',
})
export class PlayersComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly playersService = inject(PlayersService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public platformOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('active_platform')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));
  public statusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('user_status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  /**
   * Default `/players-management/players` = demo list (reals + client fakes).
   * `?q=` matching this value = real players only (server pagination).
   */
  public isFakeListMode = true;
  private demoAllRows: PlayerListRow[] = [];
  private needsDemoReload = true;

  public searchForm: FormGroup;
  private readonly list = createListPageState<PlayerListRow>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly tableColumnCount = 13;
  public readonly emptyCell = EMPTY_CELL;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  public readonly inactiveDaysOptions = [
    { value: '', label: 'Any activity' },
    { value: '7', label: '7+ days' },
    { value: '14', label: '14+ days' },
    { value: '30', label: '30+ days' },
  ];

  constructor() {
    this.searchForm = this.fb.group({ ...DEFAULT_FILTERS });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap.get('q');
    if (q != null && q !== '') {
      if (q !== REAL_PLAYERS_QUERY) {
        void this.router.navigate(['/players-management/players'], { replaceUrl: true });
        return;
      }
      this.isFakeListMode = false;
    } else {
      this.isFakeListMode = true;
      void ensureFakePlayersCached();
    }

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
    if (this.isFakeListMode) {
      this.applyDemoPage();
    } else {
      this.loadHttpData();
    }
  }

  public loadHttpData(): void {
    if (this.isFakeListMode) {
      this.loadDemoModeData();
      return;
    }

    this.reloadList();
  }

  private fetchList(): Observable<{ data?: PlayerListRow[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    return this.playersService.getList(
      buildListParams(this.currentPage, this.pageSize, this.sortState, {
        search: (filters.search ?? '').trim(),
        status: filters.status ?? '',
        active_platform: filters.active_platform ?? '',
        inactive_days: filters.inactive_days ?? '',
        created_after: formatCalendarDate(filters.created_after) ?? undefined,
        created_before: formatCalendarDate(filters.created_before) ?? undefined,
      })
    );
  }

  private loadDemoModeData(): void {
    if (this.demoAllRows.length > 0 && !this.needsDemoReload) {
      this.applyDemoPage();
      return;
    }

    this.list.beginLoad();
    const fakesReady = ensureFakePlayersCached();
    this.playersService.getList({ all: true }).subscribe({
      next: (res) => {
        void fakesReady
          .then((fakes) => {
            const real = ((res.data ?? []) as PlayerListRow[]).filter((row) => {
              const country = (row.country ?? '').trim().toLowerCase();
              return !country || country === 'pakistan';
            });
            this.demoAllRows = real.concat(fakes);
            this.needsDemoReload = false;
            this.applyDemoPage();
          })
          .catch(() => {
            this.list.completeError();
            this.messageService.error('Failed to Load Players.');
          });
      },
      error: () => {
        this.list.completeError();
        this.messageService.error('Failed to Load Players.');
      },
    });
  }

  private applyDemoPage(): void {
    const filtered = this.filterDemoRows(this.demoAllRows);
    const sorted = this.sortDemoRows(filtered);
    const start = this.currentPage * this.pageSize;
    this.list.completeSuccess(sorted.slice(start, start + this.pageSize), sorted.length);
  }

  private filterDemoRows(rows: PlayerListRow[]): PlayerListRow[] {
    const filters = this.searchForm.value;
    const search = ((filters.search as string) ?? '').trim().toLowerCase();
    const status = (filters.status as string) ?? '';
    const platform = (filters.active_platform as string) ?? '';
    const inactiveDaysRaw = (filters.inactive_days as string) ?? '';
    const inactiveDays = inactiveDaysRaw ? Number(inactiveDaysRaw) : 0;
    const after: Date | null = filters.created_after ?? null;
    const before: Date | null = filters.created_before ?? null;

    return rows.filter((row) => {
      if (search) {
        const hay = `${row.name ?? ''} ${row.nickname ?? ''} ${row.email ?? ''} ${row.phone ?? ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (status && row.status_enum !== status) return false;
      if (platform === 'untracked') {
        if (row.active_platform) return false;
      } else if (platform && row.active_platform !== platform) {
        return false;
      }
      if (inactiveDays > 0) {
        const cutoff = Date.now() - inactiveDays * 86_400_000;
        const at = row.last_active_at ? new Date(row.last_active_at).getTime() : null;
        if (at != null && !Number.isNaN(at) && at > cutoff) return false;
      }
      if (after || before) {
        const created = row.created_at ? new Date(row.created_at) : null;
        if (!created || Number.isNaN(created.getTime())) return false;
        if (after) {
          const start = new Date(after);
          start.setHours(0, 0, 0, 0);
          if (created < start) return false;
        }
        if (before) {
          const end = new Date(before);
          end.setHours(23, 59, 59, 999);
          if (created > end) return false;
        }
      }
      return true;
    });
  }

  private sortDemoRows(rows: PlayerListRow[]): PlayerListRow[] {
    const active = this.sortState.active;
    const dir = this.sortState.direction;
    if (!active || !dir) return rows;

    const mul = dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = a[active as keyof PlayerListRow];
      const bv = b[active as keyof PlayerListRow];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * mul;
      if (typeof av === 'boolean' && typeof bv === 'boolean') return (Number(av) - Number(bv)) * mul;
      if ((typeof av === 'string' || typeof av === 'number') && (typeof bv === 'string' || typeof bv === 'number')) {
        return String(av).localeCompare(String(bv)) * mul;
      }
      return 0;
    });
  }

  private afterRealMutation(result: unknown): void {
    if (!result) return;
    this.needsDemoReload = true;
    this.loadHttpData();
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManagePlayerDialogComponent, ManagePlayerDialogResult>(
      ManagePlayerDialogComponent,
      { mode: 'create' },
      (result) => this.afterRealMutation(result),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openImportPlayersCsvDialog(): void {
    this.messageService.openDialog<ImportPlayersCsvDialogComponent, boolean>(
      ImportPlayersCsvDialogComponent,
      {},
      (result) => this.afterRealMutation(result),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openEditDialog(user: User): void {
    if (isFakePlayer(user)) return;
    this.messageService.openDialog<ManagePlayerDialogComponent, ManagePlayerDialogResult>(
      ManagePlayerDialogComponent,
      { mode: 'edit', user },
      (result) => this.afterRealMutation(result),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openPlayerStats(user: User): void {
    if (isFakePlayer(user)) return;
    void this.router.navigate(['/players-management/players', user.id, 'stats']);
  }

  public openBroadcastBanDialog(user: User): void {
    if (isFakePlayer(user)) return;
    this.sub.add(
      this.messageService
        .prompt(
          'Ban Broadcaster?',
          `${user.name} will lose broadcast access and any active broadcast will be ended immediately. Continue?`,
          { acceptText: 'Ban', rejectText: 'Cancel', danger: true }
        )
        .afterClosed()
        .subscribe((confirmed) => {
          if (!confirmed) return;
          this.playersService.banBroadcaster(user.id).subscribe({
            next: () => this.afterRealMutation(true),
            error: () => this.messageService.error('Failed to revoke broadcast access.'),
          });
        })
    );
  }

  public formatLastActive(iso: string | null | undefined): string {
    if (!iso) return 'Never';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Never';
    return formatDistanceToNowStrict(d, { addSuffix: true });
  }

  public cityCountryLine(user: User): string {
    return cityCountryLine(user.city, user.country);
  }
}
