import { AsyncPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { map, Observable, Subscription } from 'rxjs';

import { type AwardShowRow, AwardShowService } from 'src/app/services/award-show.service';
import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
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
import { environment } from 'src/environments/environment';

import {
  CreateAwardShowDialogComponent,
  type CreateAwardShowDialogResult,
} from './create-award-show-dialog/create-award-show-dialog.component';

const DEFAULT_FILTERS = { status: '', search: '' } as const;
const ENTITY_PLURAL = 'award shows';
const DEFAULT_SORT: SortLike = { active: 'id', direction: 'desc' };

@Component({
  selector: 'app-award-shows-list',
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
  templateUrl: './award-shows-list.component.html',
})
export class AwardShowsListComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly showService = inject(AwardShowService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<AwardShowRow>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly displayedColumnCount = 8;

  public statusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('award_show_status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      status: [DEFAULT_FILTERS.status],
      search: [DEFAULT_FILTERS.search],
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

  public loadHttpData(): void {
    this.reloadList();
  }

  private fetchList(): Observable<{ data?: AwardShowRow[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    return this.showService.getList({
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {
        status: filters.status ?? '',
        search: filters.search ?? '',
      }),
    });
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<CreateAwardShowDialogComponent, CreateAwardShowDialogResult>(
      CreateAwardShowDialogComponent,
      {},
      ({ id, page }) => void this.router.navigate(['/fan-awards/shows', id, page]),
      { widthSize: 'md', disableClose: true }
    );
  }

  /** Copies the show's public link on the website (`/awards/<slug>`). */
  public copyLink(show: AwardShowRow): void {
    const url = `${environment.appUrl}/awards/${show.slug}`;
    navigator.clipboard
      .writeText(url)
      .then(() => this.messageService.success('Link Copied to Clipboard.'))
      .catch(() => this.messageService.error('Failed to Copy Link.'));
  }
}
