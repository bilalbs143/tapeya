import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { InputText } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { forkJoin, Subscription, EMPTY } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

import { ManageTeamDialogComponent } from '../teams/manage-team-dialog/manage-team-dialog.component';

import { MessageService } from 'src/app/services/message.service';
import { type TeamRow } from 'src/app/services/teams.service';
import { TournamentTeamsService, type TournamentTeamRow } from 'src/app/services/tournament-teams.service';
import { TournamentsService, type Tournament } from 'src/app/services/tournaments.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EmptyDataMessageComponent } from 'src/app/shared/components/empty-data-message/empty-data-message.component';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { bindListSearchFormLiveReload } from 'src/app/shared/functions/list-page-paging.function';
import type { SortLike } from 'src/app/shared/functions/list-params.function';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import { AttachTournamentTeamsDialogComponent } from './attach-tournament-teams-dialog/attach-tournament-teams-dialog.component';
import { EditTournamentTeamGroupDialogComponent } from './edit-tournament-team-group-dialog/edit-tournament-team-group-dialog.component';

const DEFAULT_FILTERS = {
  search: '',
} as const;

const DEFAULT_SORT: SortLike = { active: 'name', direction: 'asc' };

@Component({
  selector: 'app-tournament-teams-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    InputText,
    TableModule,
    TablerIconsModule,
    CommonSharedModule,
    EmptyDataMessageComponent,
    FormFieldComponent,
  ],
  templateUrl: './tournament-teams-tab.component.html',
})
export class TournamentTeamsTabComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly teamsService = inject(TournamentTeamsService);
  private readonly tournamentsService = inject(TournamentsService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly sub = new Subscription();

  public searchForm: FormGroup;
  /** Full result set; table shows {@link pagedRows}. */
  public allRows: TournamentTeamRow[] = [];
  public readonly pagedRows = signal<TournamentTeamRow[]>([]);
  public sortState: SortLike = { ...DEFAULT_SORT };
  public tournament: Tournament | null = null;
  public readonly isLoading = signal(true);
  /** True when the last load used a non-empty search (for empty-state copy). */
  public searchActive = false;
  public readonly emptyCell = EMPTY_CELL;
  public readonly pageSizeOptions = this.paginatorConfig.pageSizeOptions;
  public pageSize = this.paginatorConfig.pageSize;
  public pageIndex = 0;

  /** Alias for shared live-search binder (`bindListSearchFormLiveReload`). */
  public get currentPage(): number {
    return this.pageIndex;
  }
  public set currentPage(value: number) {
    this.pageIndex = value;
  }

  public tournamentId = 0;

  constructor() {
    this.searchForm = this.fb.group({
      search: [DEFAULT_FILTERS.search],
    });
  }

  public get numberOfGroups(): number {
    return this.tournament?.number_of_groups != null && this.tournament.number_of_groups > 0
      ? this.tournament.number_of_groups
      : 1;
  }

  public get hasNoTeams(): boolean {
    return !this.isLoading() && !this.searchActive && this.allRows.length === 0;
  }

  public get hasFilterEmpty(): boolean {
    return !this.isLoading() && this.searchActive && this.allRows.length === 0;
  }

  public ngOnInit(): void {
    this.sub.add(bindListSearchFormLiveReload(this));
    this.sub.add(
      this.route
        .parent!.paramMap.pipe(
          switchMap((params) => {
            const idRaw = params.get('tournamentId');
            if (!idRaw) {
              return EMPTY;
            }

            const id = Number(idRaw);
            if (!Number.isFinite(id) || id <= 0) {
              return EMPTY;
            }

            this.tournamentId = id;
            this.isLoading.set(true);

            return forkJoin({
              tournament: this.tournamentsService.getById(id),
              teams: this.teamsService.listTeams(id, this.listParams()),
            }).pipe(
              catchError(() => {
                this.isLoading.set(false);
                return EMPTY;
              })
            );
          })
        )
        .subscribe(({ tournament, teams }) => {
          this.tournament = tournament.data ?? null;
          this.applyTeamsResponse(teams.data ?? []);
          this.isLoading.set(false);
        })
    );
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public resetSearchForm(): void {
    this.searchForm.reset({ ...DEFAULT_FILTERS }, { emitEvent: false });
    this.pageIndex = 0;
    this.loadHttpData();
  }

  public loadHttpData(): void {
    this.load();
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
    this.pageIndex = 0;
    this.refreshPagedRows();
  }

  private listParams(): Record<string, unknown> {
    const search = String(this.searchForm.value.search ?? '').trim();
    this.searchActive = search.length > 0;
    const params: Record<string, unknown> = {};
    if (search) {
      params['filter[search]'] = search;
    }
    return params;
  }

  private applyTeamsResponse(rows: TournamentTeamRow[]): void {
    this.allRows = rows;
    this.pageIndex = 0;
    this.refreshPagedRows();
  }

  private sortRows(rows: TournamentTeamRow[]): TournamentTeamRow[] {
    const active = this.sortState.active;
    const dir = this.sortState.direction;
    if (!active || !dir) return rows;

    const mul = dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      let av: string | number;
      let bv: string | number;
      switch (active) {
        case 'name':
          av = a.name ?? '';
          bv = b.name ?? '';
          break;
        case 'code':
          av = a.code ?? '';
          bv = b.code ?? '';
          break;
        case 'sponsor':
          av = typeof a.sponsor === 'string' ? a.sponsor : '';
          bv = typeof b.sponsor === 'string' ? b.sponsor : '';
          break;
        case 'group':
          av = a.group_index ?? Number.MAX_SAFE_INTEGER;
          bv = b.group_index ?? Number.MAX_SAFE_INTEGER;
          break;
        default:
          return 0;
      }
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * mul;
      return String(av).localeCompare(String(bv)) * mul;
    });
  }

  private refreshPagedRows(): void {
    const sorted = this.sortRows(this.allRows);
    const start = this.pageIndex * this.pageSize;
    this.pagedRows.set(sorted.slice(start, start + this.pageSize));
  }

  private load(): void {
    this.isLoading.set(true);
    forkJoin({
      tournament: this.tournamentsService.getById(this.tournamentId),
      teams: this.teamsService.listTeams(this.tournamentId, this.listParams()),
    }).subscribe({
      next: ({ tournament, teams }) => {
        this.tournament = tournament.data ?? null;
        this.applyTeamsResponse(teams.data ?? []);
        this.isLoading.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoading.set(false);
        this.cdr.markForCheck();
      },
    });
  }

  public openAttachTeams(): void {
    this.teamsService.listTeams(this.tournamentId).subscribe({
      next: (res) => {
        this.messageService.openDialog<AttachTournamentTeamsDialogComponent, boolean>(
          AttachTournamentTeamsDialogComponent,
          {
            tournamentId: this.tournamentId,
            numberOfGroups: this.numberOfGroups,
            numberOfTeams: this.tournament?.number_of_teams ?? null,
            attachedTeamIds: (res.data ?? []).map((t) => t.id),
          },
          (saved) => saved && this.load(),
          { widthSize: 'sm', disableClose: true }
        );
      },
      error: () => this.messageService.error('Could not load attached teams.'),
    });
  }

  public openEditGroup(team: TournamentTeamRow): void {
    this.messageService.openDialog<EditTournamentTeamGroupDialogComponent, boolean>(
      EditTournamentTeamGroupDialogComponent,
      {
        tournamentId: this.tournamentId,
        teamId: team.id,
        teamName: team.name,
        numberOfGroups: this.numberOfGroups,
        currentGroup: team.group_index ?? null,
      },
      (saved) => saved && this.load(),
      { widthSize: 'sm', disableClose: true }
    );
  }

  public openTeamSquad(team: TournamentTeamRow): void {
    void this.router.navigate(['/tournaments-management/tournaments', this.tournamentId, 'teams', team.id, 'squad']);
  }

  public openEditTeam(team: TournamentTeamRow): void {
    this.messageService.openDialog<ManageTeamDialogComponent, TeamRow>(
      ManageTeamDialogComponent,
      { mode: 'edit', team: this.toTeamRow(team) },
      (saved) => saved && this.load(),
      { widthSize: 'md', disableClose: true }
    );
  }

  private toTeamRow(row: TournamentTeamRow): TeamRow {
    return {
      id: row.id,
      name: row.name,
      code: row.code ?? '',
      country: row.country ?? '',
      city: row.city ?? '',
      logo: row.logo,
      sponsor: typeof row.sponsor === 'string' ? row.sponsor : null,
      icon_players: typeof row.icon_players === 'string' ? row.icon_players : null,
      owner_id: row.owner_id ?? row.owner?.id ?? 0,
      owner: row.owner ?? null,
    };
  }

  public confirmDetachTeam(team: TournamentTeamRow): void {
    this.sub.add(
      this.messageService
        .prompt(
          'Remove Team from Tournament?',
          `Detach"${team.name}" from this tournament? Scheduled or started matches involving this team must be cleared first.`,
          { acceptText: 'Remove', rejectText: 'Cancel', danger: true }
        )
        .afterClosed()
        .subscribe((confirmed) => {
          if (confirmed) {
            this.teamsService.detachTeam(this.tournamentId, team.id).subscribe({
              next: () => {
                this.messageService.success('Team removed from tournament.');
                this.load();
              },
              error: () => this.messageService.error('Could not remove team. Check matches and toss status.'),
            });
          }
        })
    );
  }

  public onPage(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.refreshPagedRows();
  }
}
