import { AsyncPipe, DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  inject,
  DestroyRef,
} from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { map, Observable, Subscription } from 'rxjs';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { type InterestCampaign, InterestCampaignService } from 'src/app/services/interest-campaign.service';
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

import { ManageCampaignDialogComponent } from './manage-campaign-dialog/manage-campaign-dialog.component';

const LINKED_OPTIONS: { value: '' | 'true' | 'false'; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'true', label: 'Linked Tournament' },
  { value: 'false', label: 'Custom Title' },
];

const DEFAULT_FILTERS = { status: '', linked: '', search: '' } as const;
const ENTITY_PLURAL = 'interest campaigns';
const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

@Component({
  selector: 'app-interest-campaigns-list',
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
  templateUrl: './interest-campaigns-list.component.html',
})
export class InterestCampaignsListComponent implements OnInit, OnChanges, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  @Input() public tournamentId: number | null = null;
  @Input() public tournamentName: string | null = null;

  private readonly campaignService = inject(InterestCampaignService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<InterestCampaign>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly linkedOptions = LINKED_OPTIONS;

  public statusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('tournament_interest_campaign_status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  public get displayedColumnCount(): number {
    return this.tournamentId !== null ? 8 : 9;
  }

  constructor() {
    this.searchForm = this.fb.group({
      status: [DEFAULT_FILTERS.status],
      linked: [DEFAULT_FILTERS.linked],
      search: [DEFAULT_FILTERS.search],
    });
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    this.sub.add(bindListSearchFormLiveReload(this));
    this.loadHttpData();
  }

  public ngOnChanges(changes: SimpleChanges): void {
    if (changes['tournamentId']) {
      this.tournamentId ??= null;
      if (!changes['tournamentId'].firstChange) {
        this.currentPage = 0;
        this.loadHttpData();
      }
    }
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

  private fetchList(): Observable<{ data?: InterestCampaign[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let params: Record<string, unknown> = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {
        status: filters.status ?? '',
      }),
    };
    if (this.tournamentId !== null) {
      params = { ...params, 'filter[tournament_id]': this.tournamentId };
    } else {
      const linked = (filters.linked ?? '').trim();
      if (linked !== '') params = { ...params, 'filter[linked]': linked };
      const search = (filters.search ?? '').trim();
      if (search !== '') params = { ...params, 'filter[tournament_name]': search };
    }
    return this.campaignService.getList(params);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageCampaignDialogComponent, boolean>(
      ManageCampaignDialogComponent,
      {
        mode: 'create',
        lockedTournamentId: this.tournamentId,
        lockedTournamentName: this.tournamentName,
      },
      (saved) => saved && this.loadHttpData(),
      { widthSize: 'md', disableClose: true }
    );
  }

  public openEditDialog(campaign: InterestCampaign): void {
    this.messageService.openDialog<ManageCampaignDialogComponent, boolean>(
      ManageCampaignDialogComponent,
      { mode: 'edit', campaign },
      (saved) => saved && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openDeleteDialog(campaign: InterestCampaign): void {
    this.sub.add(
      this.messageService
        .prompt(
          'Delete Interest Campaign?',
          `Permanently delete"${campaign.tournament_name}" and all its submissions? This cannot be undone.`,
          { acceptText: 'Delete', rejectText: 'Cancel', danger: true }
        )
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.campaignService.delete(campaign.id).subscribe({
              next: () => this.loadHttpData(),
              error: () => this.messageService.error('Failed to Delete Interest Campaign.'),
            });
          }
        })
    );
  }

  public copyLink(campaign: InterestCampaign): void {
    const url = `${environment.appUrl}/interest/${campaign.slug}`;
    navigator.clipboard
      .writeText(url)
      .then(() => this.messageService.success('Link Copied to Clipboard.'))
      .catch(() => this.messageService.error('Failed to Copy Link.'));
  }
}
