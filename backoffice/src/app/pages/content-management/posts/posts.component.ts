import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import { MessageService } from 'src/app/services/message.service';
import type { PostType, AdminPost, PostStatus } from 'src/app/services/post.service';
import { PostService } from 'src/app/services/post.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { TableImageComponent } from 'src/app/shared/components/table-image/table-image.component';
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

import { ManagePostDialogComponent } from './manage-post-dialog/manage-post-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
  type: '',
  status: '',
  has_reports: '',
} as const;
const ENTITY_PLURAL = 'posts';

const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

const POST_TYPE_OPTIONS: { value: '' | PostType; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'text', label: 'Text' },
  { value: 'image', label: 'Image' },
  { value: 'video', label: 'Video' },
  { value: 'repost', label: 'Repost' },
];

const POST_STATUS_OPTIONS: { value: '' | PostStatus; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'uploading', label: 'Uploading' },
  { value: 'processing', label: 'Processing' },
  { value: 'ready', label: 'Ready' },
  { value: 'failed', label: 'Failed' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'removed', label: 'Removed' },
];

const STATUS_LABELS: Record<PostStatus, string> = {
  uploading: 'Uploading',
  processing: 'Processing',
  ready: 'Ready',
  failed: 'Failed',
  rejected: 'Rejected',
  removed: 'Removed',
};

const TYPE_LABELS: Record<PostType, string> = {
  text: 'Text',
  image: 'Image',
  video: 'Video',
  repost: 'Repost',
};

const HAS_REPORTS_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: '1', label: 'Reported Only' },
  { value: '0', label: 'Not Reported' },
];

@Component({
  selector: 'app-posts',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    TableModule,
    TableImageComponent,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './posts.component.html',
})
export class PostsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly postService = inject(PostService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<AdminPost>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 11;
  public readonly typeOptions = POST_TYPE_OPTIONS;
  public readonly statusOptions = POST_STATUS_OPTIONS;
  public readonly hasReportsOptions = HAS_REPORTS_OPTIONS;

  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      type: [DEFAULT_FILTERS.type],
      status: [DEFAULT_FILTERS.status],
      has_reports: [DEFAULT_FILTERS.has_reports],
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

  private fetchList(): Observable<{ data?: AdminPost[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let params = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {
        status: filters.status ?? '',
      }),
    } as Record<string, unknown>;

    if ((filters.search ?? '').trim() !== '') {
      params = { ...params, 'filter[search]': (filters.search as string).trim() };
    }
    if ((filters.type ?? '').trim() !== '') {
      params = { ...params, 'filter[type]': (filters.type as string).trim() };
    }
    if ((filters.has_reports ?? '') !== '') {
      params = { ...params, 'filter[has_reports]': filters.has_reports };
    }

    return this.postService.getList(params);
  }

  public statusLabel(status: PostStatus | null | undefined): string {
    if (!status) return this.emptyCell;
    return STATUS_LABELS[status] ?? status;
  }

  public typeLabel(type: PostType | null | undefined): string {
    if (!type) return this.emptyCell;
    return TYPE_LABELS[type] ?? type;
  }

  public previewUrl(post: AdminPost): string | null {
    if (post.playback?.poster_url) return post.playback.poster_url;
    if (post.cover_url) return post.cover_url;
    const firstMedia = post.media?.find((m) => !!m.url);
    return firstMedia?.url ?? null;
  }

  public bodyText(post: AdminPost): string | null {
    return post.body ?? post.caption ?? null;
  }

  public canReprocess(post: AdminPost): boolean {
    return post.type === 'video';
  }

  public creatorLabel(post: AdminPost): string {
    const creator = post.creator;
    if (!creator) return this.emptyCell;
    return creator.nickname || creator.name || this.emptyCell;
  }

  public openManageDialog(item: AdminPost): void {
    this.messageService.openDialog<ManagePostDialogComponent, boolean>(
      ManagePostDialogComponent,
      { post: item },
      (result) => result && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openReprocessDialog(item: AdminPost): void {
    if (!this.canReprocess(item)) return;

    this.sub.add(
      this.messageService
        .prompt('Reprocess Video?', `Queue reprocessing for video post #${item.id}?`, {
          acceptText: 'Reprocess',
          rejectText: 'Cancel',
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.postService.reprocess(item.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to queue reprocessing.'),
            });
          }
        })
    );
  }

  public openDeleteDialog(item: AdminPost): void {
    this.sub.add(
      this.messageService
        .prompt('Remove Post?', `Are you sure you want to remove post #${item.id}?`, {
          acceptText: 'Remove',
          rejectText: 'Cancel',
          danger: true,
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.postService.delete(item.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to remove post.'),
            });
          }
        })
    );
  }
}
