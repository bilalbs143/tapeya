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
import type { Category } from 'src/app/services/shop/category.service';
import { CategoryService } from 'src/app/services/shop/category.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { TableImageComponent } from 'src/app/shared/components/table-image/table-image.component';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { injectListPage } from 'src/app/shared/functions/list-page-controller';
import type { SortLike } from 'src/app/shared/functions/list-params.function';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import { ManageCategoryDialogComponent } from './manage-category-dialog/manage-category-dialog.component';

const DEFAULT_FILTERS = { search: '', is_active: '', parent_id: '' } as const;
const ENTITY_PLURAL = 'categories';
const DEFAULT_SORT: SortLike = { active: 'sort_order', direction: 'asc' };

@Component({
  selector: 'app-categories',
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
  templateUrl: './categories.component.html',
})
export class CategoriesComponent {
  public readonly trackByRowId = trackByRowId;

  private readonly categoryService = inject(CategoryService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);

  private readonly list = injectListPage<Category>({
    entityPlural: ENTITY_PLURAL,
    defaultFilters: { ...DEFAULT_FILTERS },
    defaultSort: DEFAULT_SORT,
    toFilterParams: (raw) => {
      const params: Record<string, unknown> = {};
      const status = mapStatusToIsActive(typeof raw['is_active'] === 'string' ? raw['is_active'] : undefined);
      if (status !== null) params['filter[is_active]'] = status;
      const search = typeof raw['search'] === 'string' ? raw['search'].trim() : '';
      if (search) params['filter[search]'] = search;
      const parentRaw = raw['parent_id'];
      const parentId = typeof parentRaw === 'string' || typeof parentRaw === 'number' ? String(parentRaw) : '';
      if (parentId !== '') params['filter[parent_id]'] = parentId;
      return params;
    },
    load: (params) => this.categoryService.getList(params),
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

  public parentOptions: { label: string; value: string }[] = [{ label: 'All', value: '' }];
  public statusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  constructor() {
    this.loadParentOptions();
    this.loadHttpData();
  }

  private loadParentOptions(): void {
    this.categoryService.getList({ all: true, sort: 'sort_order' }).subscribe({
      next: (res) => {
        this.parentOptions = [
          { label: 'All', value: '' },
          ...(res.data ?? []).map((c) => ({ label: c.name, value: String(c.id) })),
        ];
      },
    });
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageCategoryDialogComponent, boolean>(
      ManageCategoryDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openEditDialog(category: Category): void {
    this.messageService.openDialog<ManageCategoryDialogComponent, boolean>(
      ManageCategoryDialogComponent,
      { mode: 'edit', category },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openDeleteDialog(category: Category): void {
    this.list.confirmDelete({
      title: 'Delete Category?',
      message: `Delete"${category.name}"? Products in this category will keep selling, just without a category tag.`,
      delete$: this.categoryService.delete(category.id),
    });
  }
}

function mapStatusToIsActive(value: string | undefined): string | null {
  if (value === 'active') return '1';
  if (value === 'inactive') return '0';
  return null;
}
