import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { AutoComplete, type AutoCompleteCompleteEvent, type AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { Select } from 'primeng/select';
import { of, Subscription } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';

import { ManageTeamDialogComponent } from '../../teams/manage-team-dialog/manage-team-dialog.component';

import { MessageService } from 'src/app/services/message.service';
import { type TeamRow, TeamsService } from 'src/app/services/teams.service';
import { TournamentTeamsService } from 'src/app/services/tournament-teams.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { addSearchFilter, baseListParams } from 'src/app/shared/functions/list-params.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface AttachTournamentTeamsDialogData {
  tournamentId: number;
  numberOfGroups: number;
  numberOfTeams: number | null;
  attachedTeamIds: number[];
}

@Component({
  selector: 'app-attach-tournament-teams-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ReactiveFormsModule, Select, AutoComplete, TablerIconsModule, CommonSharedModule, FormFieldComponent],
  templateUrl: './attach-tournament-teams-dialog.component.html',
  styleUrl: './attach-tournament-teams-dialog.component.scss',
})
export class AttachTournamentTeamsDialogComponent implements OnInit, OnDestroy {
  public readonly data = injectDialogData<AttachTournamentTeamsDialogData>();
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);
  private readonly teamsService = inject(TeamsService);
  private readonly tournamentTeamsService = inject(TournamentTeamsService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly sub = new Subscription();

  public readonly searchControl = this.fb.nonNullable.control('');
  public readonly groupForm = this.fb.group({
    group_index: [null as number | null],
  });

  public candidates: TeamRow[] = [];
  public selected: TeamRow[] = [];
  private lastFetched: TeamRow[] = [];

  public attachAttempted = false;

  public readonly isSubmitting = signal(false);

  public get slotsAvailable(): number | null {
    if (this.data.numberOfTeams === null) {
      return null;
    }
    return this.data.numberOfTeams - this.data.attachedTeamIds.length;
  }

  public get remainingSlots(): number | null {
    const available = this.slotsAvailable;
    if (available === null) {
      return null;
    }
    return available - this.selected.length;
  }

  public get isAtCapacity(): boolean {
    const available = this.slotsAvailable;
    return available !== null && available <= 0;
  }

  public get exceedsCapacity(): boolean {
    const remaining = this.remainingSlots;
    return remaining !== null && remaining < 0;
  }

  public get attachPrimaryDisabled(): boolean {
    if (this.selected.length === 0) {
      return true;
    }
    if (this.exceedsCapacity) {
      return true;
    }
    if (this.data.numberOfGroups > 1 && this.groupForm.invalid) {
      return true;
    }
    return false;
  }

  public get title(): string {
    return 'Attach Teams to Tournament';
  }

  public openCreateTeam(): void {
    if (this.isSubmitting()) return;

    this.messageService.openDialog<ManageTeamDialogComponent, TeamRow>(
      ManageTeamDialogComponent,
      { mode: 'create' },
      (created) => {
        const createdId = created?.id;
        if (createdId == null) return;

        if (this.selected.some((t) => t.id === createdId)) return;
        if (this.isAtCapacity) return;

        this.selected = [...this.selected, created];
        this.searchControl.setValue('', { emitEvent: false });
        this.applyCandidateFilter();
        this.cdr.markForCheck();
      },
      { widthSize: 'md', disableClose: true }
    );
  }

  public get groupOptions(): { value: number; label: string }[] {
    const n = this.data.numberOfGroups;
    if (n <= 1) {
      return [];
    }
    return Array.from({ length: n }, (_, i) => ({ value: i + 1, label: `Group ${i + 1}` }));
  }

  public ngOnInit(): void {
    if (this.data.numberOfGroups > 1) {
      this.groupForm.controls.group_index.setValidators([Validators.required, Validators.min(1)]);
      this.groupForm.controls.group_index.updateValueAndValidity();
    }
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public onTeamSearchComplete(event: AutoCompleteCompleteEvent): void {
    const params = addSearchFilter(
      baseListParams(0, this.paginatorConfig.pageSize, { active: 'name', direction: 'asc' }),
      event.query ?? ''
    );
    this.teamsService
      .getList(params)
      .pipe(catchError(() => of({ data: [] as TeamRow[] })))
      .subscribe((res) => {
        this.lastFetched = res.data ?? [];
        this.applyCandidateFilter();
        this.cdr.markForCheck();
      });
  }

  private applyCandidateFilter(): void {
    const attached = new Set(this.data.attachedTeamIds);
    const picked = new Set(this.selected.map((t) => t.id));
    this.candidates = this.lastFetched.filter((t) => !attached.has(t.id) && !picked.has(t.id));
  }

  public removeTeam(team: TeamRow): void {
    this.selected = this.selected.filter((t) => t.id !== team.id);
    this.applyCandidateFilter();
    this.cdr.markForCheck();
  }

  public onTeamSelected(event: AutoCompleteSelectEvent): void {
    const team = event.value as TeamRow;
    if (!team?.id || this.selected.some((t) => t.id === team.id)) {
      return;
    }
    if (this.remainingSlots !== null && this.remainingSlots <= 0) {
      this.searchControl.setValue('', { emitEvent: false });
      return;
    }
    this.selected = [...this.selected, team];
    this.searchControl.setValue('', { emitEvent: false });
    this.applyCandidateFilter();
    this.cdr.markForCheck();
  }

  public teamOptionLabel(t: TeamRow): string {
    return `${t.name} (${t.code})`;
  }

  public onSubmit(event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    this.attachAttempted = true;
    if (this.selected.length === 0) {
      this.cdr.markForCheck();
      return;
    }
    if (this.data.numberOfGroups > 1) {
      this.groupForm.markAllAsTouched();
      if (!this.groupForm.valid) {
        this.cdr.markForCheck();
        return;
      }
    }

    const group_index = this.data.numberOfGroups > 1 ? (this.groupForm.value.group_index as number) : null;
    this.isSubmitting.set(true);
    this.tournamentTeamsService
      .attachTeams(this.data.tournamentId, {
        team_ids: this.selected.map((t) => t.id),
        group_index: group_index ?? undefined,
      })
      .pipe(
        finalize(() => {
          this.isSubmitting.set(false);
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: () => {
          this.messageService.success('Teams attached.');
          this.dialogRef.close(true);
        },
        error: () => this.messageService.error('Could not attach teams.'),
      });
  }
}
