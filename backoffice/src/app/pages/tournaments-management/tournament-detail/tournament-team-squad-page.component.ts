import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import type { SortMeta } from 'primeng/api';
import { AutoComplete, type AutoCompleteCompleteEvent, type AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { TableModule } from 'primeng/table';
import { EMPTY, Subscription, combineLatest, forkJoin, of } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';

import {
  ManagePlayerDialogComponent,
  type ManagePlayerDialogResult,
} from 'src/app/pages/players-management/players/manage-player-dialog/manage-player-dialog.component';
import { MessageService } from 'src/app/services/message.service';
import { PlayersService } from 'src/app/services/players.service';
import {
  type SquadOccupancyRow,
  type SquadUser,
  type TournamentTeamRow,
  TournamentTeamsService,
} from 'src/app/services/tournament-teams.service';
import { UsersService } from 'src/app/services/users.service';
import type { User } from 'src/app/services/users.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EmptyDataMessageComponent } from 'src/app/shared/components/empty-data-message/empty-data-message.component';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import type { SortLike } from 'src/app/shared/functions/list-params.function';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

const DEFAULT_SORT: SortLike = { active: 'name', direction: 'asc' };

@Component({
  selector: 'app-tournament-team-squad-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    AutoComplete,
    TableModule,
    TablerIconsModule,
    CommonSharedModule,
    EmptyDataMessageComponent,
    FormFieldComponent,
  ],
  templateUrl: './tournament-team-squad-page.component.html',
})
export class TournamentTeamSquadPageComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly teamsService = inject(TournamentTeamsService);
  private readonly usersService = inject(UsersService);
  private readonly playersService = inject(PlayersService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly sub = new Subscription();

  public tournamentId = 0;
  public teamId = 0;
  public team: TournamentTeamRow | null = null;
  public selected: SquadUser[] = [];
  public readonly pagedRows = signal<SquadUser[]>([]);
  public sortState: SortLike = { ...DEFAULT_SORT };
  public readonly searchControl = new FormControl('', { nonNullable: true });
  public candidateSuggestions: SquadUser[] = [];
  public readonly isLoading = signal(true);
  public readonly isSaving = signal(false);
  public readonly emptyCell = EMPTY_CELL;
  public readonly pageSizeOptions = this.paginatorConfig.pageSizeOptions;
  public pageSize = this.paginatorConfig.pageSize;
  public pageIndex = 0;

  private occupiedByPlayerId = new Map<number, SquadOccupancyRow>();
  private saveQueued = false;

  public ngOnInit(): void {
    const parentRoute = this.route.parent;

    if (!parentRoute) {
      this.isLoading.set(false);
      this.navigateToTeams();
      return;
    }

    this.sub.add(
      combineLatest([parentRoute.paramMap, this.route.paramMap])
        .pipe(
          switchMap(([parentParams, params]) => {
            const tournamentIdRaw = parentParams.get('tournamentId');
            const teamIdRaw = params.get('teamId');

            if (!tournamentIdRaw || !teamIdRaw) {
              this.isLoading.set(false);
              this.navigateToTeams();
              return EMPTY;
            }

            const tournamentId = Number(tournamentIdRaw);
            const teamId = Number(teamIdRaw);

            if (!Number.isFinite(tournamentId) || tournamentId <= 0 || !Number.isFinite(teamId) || teamId <= 0) {
              this.isLoading.set(false);
              this.navigateToTeams();
              return EMPTY;
            }

            this.tournamentId = tournamentId;
            this.teamId = teamId;
            this.isLoading.set(true);
            this.team = null;

            return forkJoin({
              teams: this.teamsService.listTeams(tournamentId),
              squad: this.teamsService.getTeamSquad(tournamentId, teamId),
              occupancy: this.teamsService
                .getSquadOccupancy(tournamentId, teamId)
                .pipe(catchError(() => of({ data: [] as SquadOccupancyRow[] }))),
            }).pipe(
              catchError(() => {
                this.isLoading.set(false);
                this.navigateToTeams();
                return EMPTY;
              })
            );
          })
        )
        .subscribe(({ teams, squad, occupancy }) => {
          this.team = (teams.data ?? []).find((row) => row.id === this.teamId) ?? null;

          if (!this.team) {
            this.isLoading.set(false);
            this.messageService.error('Team not found on this tournament.');
            this.navigateToTeams();
            return;
          }

          this.setSquadPlayers(squad.data ?? []);
          this.occupiedByPlayerId = new Map((occupancy.data ?? []).map((row) => [row.player_id, row]));
          this.isLoading.set(false);
          this.cdr.markForCheck();
        })
    );
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public onCandidateSearchComplete(event: AutoCompleteCompleteEvent): void {
    if (this.isSaving()) return;

    this.usersService
      .adminUserSearch(event.query ?? '')
      .pipe(catchError(() => of({ data: [] as SquadUser[] })))
      .subscribe((res) => {
        const raw = res.data ?? [];
        this.candidateSuggestions = raw.filter(
          (candidate) => !this.selected.some((player) => player.id === candidate.id) && !this.occupiedByPlayerId.has(candidate.id)
        );
        this.cdr.markForCheck();
      });
  }

  public candidateOptionLabel(c: SquadUser): string {
    const tail = c.email || c.nickname || `#${c.id}`;
    return `${c.name} — ${tail}`;
  }

  private syncFromServer(): void {
    this.sub.add(
      forkJoin({
        squad: this.teamsService.getTeamSquad(this.tournamentId, this.teamId),
        occupancy: this.teamsService
          .getSquadOccupancy(this.tournamentId, this.teamId)
          .pipe(catchError(() => of({ data: [] as SquadOccupancyRow[] }))),
      }).subscribe({
        next: ({ squad, occupancy }) => {
          this.setSquadPlayers(squad.data ?? []);
          this.occupiedByPlayerId = new Map((occupancy.data ?? []).map((row) => [row.player_id, row]));
          this.pageIndex = 0;
          this.cdr.markForCheck();
        },
      })
    );
  }

  private setSquadPlayers(players: SquadUser[]): void {
    this.selected = [...players];
    this.refreshPagedRows();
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

  private sortRows(rows: SquadUser[]): SquadUser[] {
    const active = this.sortState.active;
    const dir = this.sortState.direction;
    if (!active || !dir) return rows;

    const mul = dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      let av: string;
      let bv: string;
      switch (active) {
        case 'name':
          av = a.name ?? '';
          bv = b.name ?? '';
          break;
        case 'nickname':
          av = a.nickname ?? '';
          bv = b.nickname ?? '';
          break;
        case 'email':
          av = a.email ?? '';
          bv = b.email ?? '';
          break;
        case 'phone':
          av = a.phone ?? '';
          bv = b.phone ?? '';
          break;
        default:
          return 0;
      }
      return av.localeCompare(bv) * mul;
    });
  }

  private refreshPagedRows(): void {
    const sorted = this.sortRows(this.selected);
    const start = this.pageIndex * this.pageSize;
    this.pagedRows.set(sorted.slice(start, start + this.pageSize));
  }

  private saveSquad(): void {
    if (this.isSaving()) {
      this.saveQueued = true;
      return;
    }

    this.runSaveSquad();
  }

  private runSaveSquad(): void {
    this.isSaving.set(true);
    this.cdr.markForCheck();

    this.teamsService
      .saveTeamSquad(
        this.tournamentId,
        this.teamId,
        this.selected.map((u) => u.id)
      )
      .pipe(
        finalize(() => {
          this.isSaving.set(false);
          if (this.saveQueued) {
            this.saveQueued = false;
            this.runSaveSquad();
          }
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: () => this.syncFromServer(),
        error: () => this.syncFromServer(),
      });
  }

  public navigateToTeams(): void {
    const tournamentId = this.tournamentId || Number(this.route.parent?.snapshot.paramMap.get('tournamentId') ?? 0);

    if (tournamentId) {
      void this.router.navigate(['/tournaments-management/tournaments', tournamentId, 'teams']);
      return;
    }

    void this.router.navigate(['/tournaments-management/tournaments']);
  }

  public confirmRemovePlayer(user: SquadUser): void {
    if (this.isSaving()) {
      return;
    }

    const playerName = user.name || user.nickname || `Player #${user.id}`;
    const teamName = this.team?.name ?? 'this team';

    this.sub.add(
      this.messageService
        .prompt('Remove from Squad?', `Remove"${playerName}" from ${teamName}'s squad?`, {
          acceptText: 'Remove',
          rejectText: 'Cancel',
          danger: true,
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (!confirmed || this.isSaving()) {
            return;
          }

          this.setSquadPlayers(this.selected.filter((u) => u.id !== user.id));
          this.saveSquad();
        })
    );
  }

  private toSquadUser(user: User): SquadUser {
    return {
      id: user.id,
      name: user.name,
      nickname: user.nickname,
      email: user.email,
      phone: user.phone,
    };
  }

  private addPlayerToSquad(user: SquadUser): boolean {
    if (this.isSaving()) {
      return false;
    }

    if (!user?.id || this.selected.some((u) => u.id === user.id)) {
      return false;
    }

    const occupied = this.occupiedByPlayerId.get(user.id);

    if (occupied) {
      const playerName = user.name || user.nickname || occupied.player_name;
      this.messageService.error(
        `${playerName} is already on ${occupied.team_name} in this tournament. A player can only be on one team per tournament.`
      );
      return false;
    }

    this.setSquadPlayers([...this.selected, user]);
    this.saveSquad();
    return true;
  }

  public onCandidateSelected(event: AutoCompleteSelectEvent): void {
    const user = event.value as SquadUser;
    const added = this.addPlayerToSquad(user);

    if (added || this.occupiedByPlayerId.has(user.id)) {
      this.searchControl.setValue('', { emitEvent: false });
      this.candidateSuggestions = [];
      this.cdr.markForCheck();
    }
  }

  public openCreatePlayer(): void {
    if (this.isSaving()) {
      return;
    }

    this.messageService.openDialog<ManagePlayerDialogComponent, ManagePlayerDialogResult>(
      ManagePlayerDialogComponent,
      { mode: 'create' },
      (player) => {
        if (!player) {
          return;
        }

        this.addPlayerToSquad(this.toSquadUser(player));
      },
      { widthSize: 'md', disableClose: true }
    );
  }

  public openEditPlayer(player: SquadUser): void {
    if (this.isSaving()) {
      return;
    }

    this.sub.add(
      this.playersService.getById(player.id).subscribe({
        next: (res) => {
          if (!res.data) {
            this.messageService.error('Could not load player details.');
            return;
          }

          this.messageService.openDialog<ManagePlayerDialogComponent, ManagePlayerDialogResult>(
            ManagePlayerDialogComponent,
            { mode: 'edit', user: res.data },
            (saved) => saved && this.syncFromServer(),
            { widthSize: 'md', disableClose: true }
          );
        },
      })
    );
  }

  public onPage(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.refreshPagedRows();
  }
}
