import { AsyncPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { map, Observable } from 'rxjs';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import type { Brand } from 'src/app/services/shop/brand.service';
import { BrandService } from 'src/app/services/shop/brand.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { TableImageComponent } from 'src/app/shared/components/table-image/table-image.component';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { injectListPage } from 'src/app/shared/functions/list-page-controller';
import type { SortLike } from 'src/app/shared/functions/list-params.function';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import { ManageBrandDialogComponent } from './manage-brand-dialog/manage-brand-dialog.component';

const DEFAULT_FILTERS = { search: '', is_active: '' } as const;
const DEFAULT_SORT: SortLike = { active: 'sort_order', direction: 'asc' };
const ENTITY_PLURAL = 'brands';

@Component({
  selector: 'app-brands',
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
    TableImageComponent,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './brands.component.html',
})
export class BrandsComponent {
  public readonly trackByRowId = trackByRowId;

  private readonly brandService = inject(BrandService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);

  private readonly list = injectListPage<Brand>({
    entityPlural: ENTITY_PLURAL,
    defaultFilters: { ...DEFAULT_FILTERS },
    defaultSort: DEFAULT_SORT,
    toFilterParams: (raw) => {
      const params: Record<string, unknown> = {};
      const status = mapStatusToIsActive(typeof raw['is_active'] === 'string' ? raw['is_active'] : undefined);
      if (status !== null) params['filter[is_active]'] = status;
      const search = typeof raw['search'] === 'string' ? raw['search'].trim() : '';
      if (search) params['filter[search]'] = search;
      return params;
    },
    load: (params) => this.brandService.getList(params),
  });

  public readonly searchForm = this.list.searchForm;
  public readonly rows = this.list.rows;
  public readonly totalRecords = this.list.totalRecords;
  public readonly isLoading = this.list.isLoading;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCopy = this.list.emptyCopy;
  public readonly currentPage = this.list.currentPage;
  public readonly pageSize = this.list.pageSize;
  public readonly sortState = this.list.sortState;
  public readonly emptyCell = EMPTY_CELL;

  public readonly loadHttpData = this.list.loadHttpData;
  public readonly resetSearchForm = this.list.resetSearchForm;
  public readonly onPaginationChange = this.list.onPaginationChange;
  public readonly onSort = this.list.onSort;

  public statusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  constructor() {
    this.loadHttpData();
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageBrandDialogComponent, boolean>(
      ManageBrandDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openEditDialog(brand: Brand): void {
    this.messageService.openDialog<ManageBrandDialogComponent, boolean>(
      ManageBrandDialogComponent,
      { mode: 'edit', brand },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openDeleteDialog(brand: Brand): void {
    this.list.confirmDelete({
      title: 'Delete Brand?',
      message: `Delete"${brand.name}"? Products using this brand will keep selling, just without a brand tag.`,
      delete$: this.brandService.delete(brand.id),
    });
  }
}

function mapStatusToIsActive(value: string | undefined): string | null {
  if (value === 'active') return '1';
  if (value === 'inactive') return '0';
  return null;
}
