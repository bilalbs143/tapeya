import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import type { AdCampaign, AdCampaignStatus, AdProductFamily } from 'src/app/services/ad/ad-campaign.service';
import { AdCampaignService } from 'src/app/services/ad/ad-campaign.service';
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

import { ManageAdCampaignDialogComponent } from './manage-ad-campaign-dialog/manage-ad-campaign-dialog.component';

const DEFAULT_FILTERS = { search: '', status: '', product_family: '' } as const;
const ENTITY_PLURAL = 'campaigns';
const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

type StatusFilterValue = '' | AdCampaignStatus;
type FamilyFilterValue = '' | AdProductFamily;

const STATUS_OPTIONS: { value: StatusFilterValue; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'ended', label: 'Ended' },
];

const FAMILY_OPTIONS: { value: FamilyFilterValue; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'in_feed', label: 'In-Feed' },
  { value: 'watch', label: 'Watch' },
];

@Component({
  selector: 'app-ad-campaigns',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    TableModule,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './campaigns.component.html',
})
export class AdCampaignsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly campaignService = inject(AdCampaignService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<AdCampaign>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly statusOptions = STATUS_OPTIONS;
  public readonly familyOptions = FAMILY_OPTIONS;
  public readonly tableColumnCount = 9;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
      status: [DEFAULT_FILTERS.status],
      product_family: [DEFAULT_FILTERS.product_family],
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

  public surfacesLabel(row: AdCampaign): string {
    const labels: Record<string, string> = {
      home_feed: 'Home Feed',
      reels_feed: 'Reels Feed',
      live_overlay: 'Live Overlay',
      live_break: 'Live Break',
      highlight_preroll: 'Highlight Pre-roll',
      highlight_overlay: 'Highlight Overlay',
      highlight_midroll: 'Highlight Mid-roll',
      entertainment_preroll: 'Entertainment Pre-roll',
      entertainment_overlay: 'Entertainment Overlay',
      entertainment_midroll: 'Entertainment Mid-roll',
    };
    const values = row.surfaces ?? [];
    if (!values.length) return this.emptyCell;
    return values.map((s) => labels[s] ?? s).join(', ');
  }

  public familyLabel(row: AdCampaign): string {
    return row.product_family_label ?? (row.product_family === 'watch' ? 'Watch' : 'In-Feed');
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

  private fetchList(): Observable<{ data?: AdCampaign[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let params = { ...buildListParams(this.currentPage, this.pageSize, this.sortState, {}) } as Record<string, unknown>;
    if ((filters.status ?? '').trim() !== '') {
      params = { ...params, 'filter[status]': filters.status };
    }
    if ((filters.product_family ?? '').trim() !== '') {
      params = { ...params, 'filter[product_family]': filters.product_family };
    }
    if ((filters.search ?? '').trim() !== '') {
      params = { ...params, 'filter[search]': (filters.search as string).trim() };
    }
    return this.campaignService.getList(params);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageAdCampaignDialogComponent, boolean>(
      ManageAdCampaignDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      { widthSize: 'lg', disableClose: true }
    );
  }

  public openEditDialog(campaign: AdCampaign): void {
    this.messageService.openDialog<ManageAdCampaignDialogComponent, boolean>(
      ManageAdCampaignDialogComponent,
      { mode: 'edit', campaign },
      (result) => result && this.loadHttpData(),
      { widthSize: 'lg', disableClose: true }
    );
  }

  public openDeleteDialog(campaign: AdCampaign): void {
    this.sub.add(
      this.messageService
        .prompt('Delete Campaign?', `Delete"${campaign.name}"? Creatives under it will be removed.`, {
          acceptText: 'Delete',
          rejectText: 'Cancel',
          danger: true,
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.campaignService.delete(campaign.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to delete campaign.'),
            });
          }
        })
    );
  }
}
