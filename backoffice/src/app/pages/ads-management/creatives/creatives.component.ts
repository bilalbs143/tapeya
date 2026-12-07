import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import type { AdCreative, AdCreativeStatus } from 'src/app/services/ad/ad-creative.service';
import { AdCreativeService } from 'src/app/services/ad/ad-creative.service';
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

import { ManageAdCreativeDialogComponent } from './manage-ad-creative-dialog/manage-ad-creative-dialog.component';

const DEFAULT_FILTERS = { search: '', status: '' } as const;
const ENTITY_PLURAL = 'creatives';
const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

type StatusFilterValue = '' | AdCreativeStatus;

const STATUS_OPTIONS: { value: StatusFilterValue; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'pending_review', label: 'Pending Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'paused', label: 'Paused' },
];

@Component({
  selector: 'app-ad-creatives',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, TablerIconsModule, InputText, Select, TableModule, CommonSharedModule, FormFieldComponent],
  templateUrl: './creatives.component.html',
})
export class AdCreativesComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly creativeService = inject(AdCreativeService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<AdCreative>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly statusOptions = STATUS_OPTIONS;
  public readonly tableColumnCount = 7;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public readonly actionBusyId = signal<number | null>(null);
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({ search: [DEFAULT_FILTERS.search], status: [DEFAULT_FILTERS.status] });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    this.sub.add(bindListSearchFormLiveReload(this));
    this.loadHttpData();
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public ctaTypeLabel(type: string | null | undefined): string {
    if (type === 'deep_link') return 'Deep Link';
    if (type === 'whatsapp') return 'WhatsApp';
    if (type === 'url') return 'URL';
    return type || this.emptyCell;
  }

  public canApprove(row: AdCreative): boolean {
    return row.status === 'pending_review' || row.status === 'rejected' || row.status === 'paused';
  }

  public canReject(row: AdCreative): boolean {
    return row.status === 'pending_review' || row.status === 'approved';
  }

  public canPause(row: AdCreative): boolean {
    return row.status === 'approved';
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

  private fetchList(): Observable<{ data?: AdCreative[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let params = { ...buildListParams(this.currentPage, this.pageSize, this.sortState, {}) } as Record<string, unknown>;
    if ((filters.status ?? '').trim() !== '') {
      params = { ...params, 'filter[status]': filters.status };
    }
    if ((filters.search ?? '').trim() !== '') {
      params = { ...params, 'filter[search]': (filters.search as string).trim() };
    }
    return this.creativeService.getList(params);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageAdCreativeDialogComponent, boolean>(
      ManageAdCreativeDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openEditDialog(creative: AdCreative): void {
    this.messageService.openDialog<ManageAdCreativeDialogComponent, boolean>(
      ManageAdCreativeDialogComponent,
      { mode: 'edit', creative },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public approve(row: AdCreative): void {
    this.runAction(row.id, () => this.creativeService.approve(row.id), 'Failed to approve creative.');
  }

  public reject(row: AdCreative): void {
    this.sub.add(
      this.messageService
        .prompt('Reject Creative?', `Reject"${row.name}"? It will not serve until approved again.`, {
          acceptText: 'Reject',
          rejectText: 'Cancel',
          danger: true,
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.runAction(row.id, () => this.creativeService.reject(row.id), 'Failed to reject creative.');
          }
        })
    );
  }

  public pause(row: AdCreative): void {
    this.runAction(row.id, () => this.creativeService.pause(row.id), 'Failed to pause creative.');
  }

  private runAction(id: number, request: () => ReturnType<AdCreativeService['approve']>, errorMessage: string): void {
    this.actionBusyId.set(id);
    request().subscribe({
      next: () => {
        this.actionBusyId.set(null);
        this.loadHttpData();
      },
      error: () => {
        this.actionBusyId.set(null);
        this.messageService.error(errorMessage);
      },
    });
  }
}
