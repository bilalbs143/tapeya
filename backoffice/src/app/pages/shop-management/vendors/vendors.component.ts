import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import { MessageService } from 'src/app/services/message.service';
import type { Vendor } from 'src/app/services/shop/vendor.service';
import { VendorService } from 'src/app/services/shop/vendor.service';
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

import { ManageVendorDialogComponent } from './manage-vendor-dialog/manage-vendor-dialog.component';
import { VendorReasonDialogComponent } from './vendor-reason-dialog/vendor-reason-dialog.component';

const DEFAULT_FILTERS = { search: '', status: '' } as const;
const ENTITY_PLURAL = 'vendors';
const DEFAULT_SORT: SortLike = { active: 'id', direction: 'desc' };

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'rejected', label: 'Rejected' },
];

@Component({
  selector: 'app-vendors',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, TablerIconsModule, InputText, Select, TableModule, CommonSharedModule, FormFieldComponent],
  templateUrl: './vendors.component.html',
})
export class VendorsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly vendorService = inject(VendorService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<Vendor>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly statusFilterOptions = STATUS_FILTER_OPTIONS;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      status: [DEFAULT_FILTERS.status],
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

  private fetchList(): Observable<{ data?: Vendor[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let params = { ...buildListParams(this.currentPage, this.pageSize, this.sortState, {}) } as Record<string, unknown>;
    if ((filters.search ?? '').trim() !== '') {
      params = { ...params, 'filter[search]': (filters.search as string).trim() };
    }
    if ((filters.status ?? '') !== '') {
      params = { ...params, 'filter[status]': filters.status };
    }
    return this.vendorService.getList(params);
  }

  public statusLabel(vendor: Vendor): string {
    if (vendor.status_label) return vendor.status_label;
    if (!vendor.status) return this.emptyCell;
    return vendor.status.charAt(0).toUpperCase() + vendor.status.slice(1);
  }

  public canApprove(vendor: Vendor): boolean {
    return vendor.status === 'pending' || vendor.status === 'suspended' || vendor.status === 'rejected';
  }

  public canSuspend(vendor: Vendor): boolean {
    return vendor.status === 'approved';
  }

  public canReject(vendor: Vendor): boolean {
    return vendor.status === 'pending' && !vendor.is_platform;
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageVendorDialogComponent, boolean>(
      ManageVendorDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openEditDialog(vendor: Vendor): void {
    this.messageService.openDialog<ManageVendorDialogComponent, boolean>(
      ManageVendorDialogComponent,
      { mode: 'edit', vendor },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public approveVendor(vendor: Vendor): void {
    this.sub.add(
      this.messageService
        .prompt('Approve Vendor?', `Approve"${vendor.store_name}"?`, { acceptText: 'Approve', rejectText: 'Cancel' })
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.vendorService.approve(vendor.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to approve vendor.'),
            });
          }
        })
    );
  }

  public suspendVendor(vendor: Vendor): void {
    this.messageService.openDialog<VendorReasonDialogComponent, string>(
      VendorReasonDialogComponent,
      {
        title: 'Suspend Vendor',
        message: `Suspend"${vendor.store_name}"? Products from this store will be hidden from shoppers.`,
        confirmText: 'Suspend',
        reasonLabel: 'Suspension Reason',
      },
      (reason) => {
        this.vendorService.suspend(vendor.id, { suspension_reason: reason.trim() || null }).subscribe({
          next: () => this.loadHttpData(),
          error: () => this.messageService.error('Failed to suspend vendor.'),
        });
      },
      { widthSize: 'sm', disableClose: true }
    );
  }

  public rejectVendor(vendor: Vendor): void {
    this.messageService.openDialog<VendorReasonDialogComponent, string>(
      VendorReasonDialogComponent,
      {
        title: 'Reject Vendor',
        message: `Reject application for"${vendor.store_name}"?`,
        confirmText: 'Reject',
        reasonLabel: 'Rejection Reason',
      },
      (reason) => {
        this.vendorService.reject(vendor.id, { rejection_reason: reason.trim() || null }).subscribe({
          next: () => this.loadHttpData(),
          error: () => this.messageService.error('Failed to reject vendor.'),
        });
      },
      { widthSize: 'sm', disableClose: true }
    );
  }

  public openDeleteDialog(vendor: Vendor): void {
    if (vendor.is_platform) {
      return;
    }
    this.sub.add(
      this.messageService
        .prompt(
          'Delete Vendor?',
          `Delete"${vendor.store_name}"? Vendors with existing products can't be deleted — remove or reassign their products first.`,
          { acceptText: 'Delete', rejectText: 'Cancel', danger: true }
        )
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.vendorService.delete(vendor.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to delete vendor.'),
            });
          }
        })
    );
  }
}
