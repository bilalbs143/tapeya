import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';

import { MessageService } from 'src/app/services/message.service';
import { TeamsService, type TeamRow } from 'src/app/services/teams.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { TableImageComponent } from 'src/app/shared/components/table-image/table-image.component';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { cityCountryLine } from 'src/app/shared/functions/display.helper';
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

import { ManageTeamDialogComponent } from './manage-team-dialog/manage-team-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
} as const;
const ENTITY_PLURAL = 'teams';

const DEFAULT_SORT: SortLike = { active: 'name', direction: 'asc' };

@Component({
  selector: 'app-teams',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    TableModule,
    TableImageComponent,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './teams.component.html',
})
export class TeamsComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly teamsService = inject(TeamsService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public searchForm: FormGroup;
  private readonly list = createListPageState<TeamRow>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 9;
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;
  public readonly isLoading = this.list.isLoading;
  public sortState: SortLike = { ...DEFAULT_SORT };

  constructor() {
    this.pageSize = this.paginatorConfig.pageSize;
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
    });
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

  private fetchList(): Observable<{ data?: TeamRow[]; meta?: { total?: number } }> {
    const filters = this.searchForm.value as { search?: string };
    const params = buildListParams(this.currentPage, this.pageSize, this.sortState, {
      search: filters.search ?? '',
    });
    return this.teamsService.getList(params);
  }

  public openCreateDialog(): void {
    this.messageService.openDialog<ManageTeamDialogComponent, TeamRow>(
      ManageTeamDialogComponent,
      { mode: 'create' },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openEditDialog(team: TeamRow): void {
    this.messageService.openDialog<ManageTeamDialogComponent, TeamRow>(
      ManageTeamDialogComponent,
      { mode: 'edit', team },
      (result) => result && this.loadHttpData(),
      {
        widthSize: 'md',
        disableClose: true,
      }
    );
  }

  public openDeleteDialog(team: TeamRow): void {
    this.sub.add(
      this.messageService
        .prompt(
          'Delete Team?',
          `Delete"${team.name}"? Teams that appear in any match can't be deleted — remove or reassign those matches first.`,
          { acceptText: 'Delete', rejectText: 'Cancel', danger: true }
        )
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.teamsService.delete(team.id).subscribe({
              next: () => {
                this.messageService.success('Team deleted.');
                this.loadHttpData();
              },
              error: () => this.messageService.error('Could not delete team. It may still be referenced by matches.'),
            });
          }
        })
    );
  }

  public rowNumber(index: number): number {
    return this.currentPage * this.pageSize + index + 1;
  }

  public cityCountryLine(team: TeamRow): string {
    return cityCountryLine(team.city, team.country);
  }
}
