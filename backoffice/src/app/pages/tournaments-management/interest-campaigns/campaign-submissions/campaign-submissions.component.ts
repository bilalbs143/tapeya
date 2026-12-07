import { AsyncPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { map, Observable, Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';

import { CampaignDetailStateService } from '../campaign-detail/campaign-detail-state.service';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { InterestCampaignService } from 'src/app/services/interest-campaign.service';
import { type InterestSubmission, InterestSubmissionService } from 'src/app/services/interest-submission.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { birthdateAgeLine, cityCountryLine } from 'src/app/shared/functions/display.helper';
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

import { ManageSubmissionDialogComponent } from './manage-submission-dialog/manage-submission-dialog.component';
import { SubmissionNotesDialogComponent } from './submission-notes-dialog/submission-notes-dialog.component';

const DEFAULT_FILTERS = { status: '', search: '' } as const;
const ENTITY_PLURAL = 'submissions';
const DEFAULT_SORT: SortLike = { active: 'created_at', direction: 'desc' };

@Component({
  selector: 'app-campaign-submissions',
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
  ],
  templateUrl: './campaign-submissions.component.html',
})
export class CampaignSubmissionsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly submissionService = inject(InterestSubmissionService);
  private readonly campaignService = inject(InterestCampaignService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly campaignState = inject(CampaignDetailStateService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public campaignId!: number;
  public searchForm: FormGroup;
  private readonly list = createListPageState<InterestSubmission>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 10;

  public statusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('tournament_interest_submission_status')
    .pipe(map((opts) => [{ value: '', label: 'All' }, ...opts]));

  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public readonly isExporting = signal(false);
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
    this.sub.add(
      this.route.parent!.paramMap.subscribe((params) => {
        const id = Number(params.get('campaignId'));
        if (!id) {
          this.messageService.error('Invalid Campaign ID.');
          return;
        }
        this.campaignId = id;
        this.currentPage = 0;
        this.loadHttpData();
      })
    );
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

  public exportCsv(): void {
    if (!this.campaignId || this.isExporting()) return;

    const filters = this.searchForm.value;
    this.isExporting.set(true);
    this.campaignService
      .exportSubmissionsCsv(this.campaignId, {
        status: filters.status ?? '',
        search: filters.search ?? '',
      })
      .pipe(finalize(() => this.isExporting.set(false)))
      .subscribe({
        error: () => this.messageService.error('Failed to Export Submissions.'),
      });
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

  private fetchList(): Observable<{ data?: InterestSubmission[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value;
    let params: Record<string, unknown> = {
      ...buildListParams(this.currentPage, this.pageSize, this.sortState, {
        status: filters.status ?? '',
      }),
      'filter[campaign_id]': this.campaignId,
    };
    const search = (filters.search ?? '').trim();
    if (search !== '') params = { ...params, 'filter[search]': search };
    return this.submissionService.getList(params);
  }

  public openEditDialog(submission: InterestSubmission): void {
    this.messageService.openDialog<ManageSubmissionDialogComponent, boolean>(
      ManageSubmissionDialogComponent,
      {
        submission,
        campaign: this.campaignState.campaign ?? submission.campaign ?? null,
      },
      (saved) => saved && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openNotesDialog(submission: InterestSubmission): void {
    this.messageService.openDialog<SubmissionNotesDialogComponent, boolean>(
      SubmissionNotesDialogComponent,
      { submission },
      (saved) => saved && this.loadHttpData(),
      {
        widthSize: 'sm',
        disableClose: true,
      }
    );
  }

  public cityCountryLine(row: InterestSubmission): string {
    return cityCountryLine(row.city, row.country);
  }

  public dobAgeLine(row: InterestSubmission): string {
    return birthdateAgeLine(row.date_of_birth);
  }

  public openDocument(row: InterestSubmission): void {
    const url = row.id_document_url?.trim();
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
