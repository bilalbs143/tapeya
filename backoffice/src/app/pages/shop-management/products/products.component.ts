import { AsyncPipe, DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { map, Observable, Subscription } from 'rxjs';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import type { Brand } from 'src/app/services/shop/brand.service';
import { BrandService } from 'src/app/services/shop/brand.service';
import type { Category } from 'src/app/services/shop/category.service';
import { CategoryService } from 'src/app/services/shop/category.service';
import type { Product } from 'src/app/services/shop/product.service';
import { ProductService } from 'src/app/services/shop/product.service';
import type { Vendor } from 'src/app/services/shop/vendor.service';
import { VendorService } from 'src/app/services/shop/vendor.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { ALL_YES_NO_FILTER_OPTIONS } from 'src/app/shared/constants/filter-options.constants';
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

import { ManageProductDialogComponent } from './manage-product-dialog/manage-product-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
  is_active: '',
  brand_id: '',
  category_id: '',
  vendor_id: '',
  is_special_offer: '',
  stock_status: '',
} as const;
const ENTITY_PLURAL = 'products';

const DEFAULT_SORT: SortLike = { active: 'id', direction: 'desc' };

const STOCK_STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'in_stock', label: 'In Stock' },
  { value: 'low_stock', label: 'Low Stock' },
  { value: 'out_of_stock', label: 'Out of Stock' },
];

@Component({
  selector: 'app-products',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    TableModule,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './products.component.html',
})
export class ProductsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly productService = inject(ProductService);
  private readonly brandService = inject(BrandService);
  private readonly categoryService = inject(CategoryService);
  private readonly vendorService = inject(VendorService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<Product>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly yesNoOptions: { value: string; label: string }[] = [...ALL_YES_NO_FILTER_OPTIONS];
  public readonly stockStatusOptions = STOCK_STATUS_OPTIONS;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };
  public brandOptions: { label: string; value: string }[] = [{ label: 'All', value: '' }];
  public categoryOptions: { label: string; value: string }[] = [{ label: 'All', value: '' }];
  public vendorOptions: { label: string; value: string }[] = [{ label: 'All', value: '' }];

  public activeOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      is_active: [DEFAULT_FILTERS.is_active],
      brand_id: [DEFAULT_FILTERS.brand_id],
      category_id: [DEFAULT_FILTERS.category_id],
      vendor_id: [DEFAULT_FILTERS.vendor_id],
      is_special_offer: [DEFAULT_FILTERS.is_special_offer],
      stock_status: [DEFAULT_FILTERS.stock_status],
    });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    this.sub.add(bindListSearchFormLiveReload(this));
    this.loadBrands();
    this.loadCategories();
    this.loadVendors();
    this.loadHttpData();
  }

  private loadBrands(): void {
    this.brandService.getList({ all: true, sort: 'name' }).subscribe({
      next: (res) => {
        const brands = res.data ?? [];
        this.brandOptions = [{ label: 'All', value: '' }, ...brands.map((b: Brand) => ({ label: b.name, value: String(b.id) }))];
      },
    });
  }

  private loadCategories(): void {
    this.categoryService.getList({ all: true, sort: 'sort_order' }).subscribe({
      next: (res) => {
        const categories = res.data ?? [];
        this.categoryOptions = [
          { label: 'All', value: '' },
          ...categories.map((c: Category) => ({ label: c.name, value: String(c.id) })),
        ];
      },
    });
  }

  private loadVendors(): void {
    this.vendorService.getList({ all: true, sort: 'store_name' }).subscribe({
      next: (res) => {
        const vendors = res.data ?? [];
        this.vendorOptions = [
          { label: 'All', value: '' },
          ...vendors.map((v: Vendor) => ({ label: v.store_name, value: String(v.id) })),
        ];
      },
    });
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  private mapStatusToIsActive(value: string | undefined): string | null {
    if (value === 'active') return '1';
    if (value === 'inactive') return '0';
    return null;
  }

  private mapYesNo(value: string | undefined): string | null {
    if (value === 'yes') return '1';
    if (value === 'no') return '0';
    return null;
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

  private fetchList(): Observable<{ data?: Product[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let params = { ...buildListParams(this.currentPage, this.pageSize, this.sortState, {}) } as Record<string, unknown>;
    const statusFilter = this.mapStatusToIsActive(filters.is_active);
    if (statusFilter !== null) params = { ...params, 'filter[is_active]': statusFilter };
    if ((filters.search ?? '').trim() !== '') params = { ...params, 'filter[search]': (filters.search as string).trim() };
    if ((filters.brand_id ?? '') !== '') params = { ...params, 'filter[brand_id]': filters.brand_id };
    if ((filters.category_id ?? '') !== '') params = { ...params, 'filter[category_id]': filters.category_id };
    if ((filters.vendor_id ?? '') !== '') params = { ...params, 'filter[vendor_id]': filters.vendor_id };
    const onSaleFilter = this.mapYesNo(filters.is_special_offer);
    if (onSaleFilter !== null) params = { ...params, 'filter[is_special_offer]': onSaleFilter };
    if ((filters.stock_status ?? '') !== '') params = { ...params, 'filter[stock_status]': filters.stock_status };
    return this.productService.getList(params);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageProductDialogComponent, boolean>(
      ManageProductDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openEditDialog(product: Product): void {
    this.messageService.openDialog<ManageProductDialogComponent, boolean>(
      ManageProductDialogComponent,
      { mode: 'edit', product },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openDeleteDialog(product: Product): void {
    this.sub.add(
      this.messageService
        .prompt('Delete Product?', `Are you sure you want to delete"${product.name}"?`, {
          acceptText: 'Delete',
          rejectText: 'Cancel',
          danger: true,
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.productService.delete(product.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to delete product.'),
            });
          }
        })
    );
  }
}
