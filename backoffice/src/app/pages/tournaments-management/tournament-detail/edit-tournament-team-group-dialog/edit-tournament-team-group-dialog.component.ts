import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Select } from 'primeng/select';
import { finalize } from 'rxjs/operators';

import { MessageService } from 'src/app/services/message.service';
import { TournamentTeamsService } from 'src/app/services/tournament-teams.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface EditTournamentTeamGroupDialogData {
  tournamentId: number;
  teamId: number;
  teamName: string;
  numberOfGroups: number;
  currentGroup: number | null;
}

@Component({
  selector: 'app-edit-tournament-team-group-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ReactiveFormsModule, Select, CommonSharedModule, FormFieldComponent],
  templateUrl: './edit-tournament-team-group-dialog.component.html',
})
export class EditTournamentTeamGroupDialogComponent implements OnInit {
  public readonly data = injectDialogData<EditTournamentTeamGroupDialogData>();
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);
  private readonly tournamentTeamsService = inject(TournamentTeamsService);
  private readonly messageService = inject(MessageService);
  private readonly cdr = inject(ChangeDetectorRef);

  public readonly form = this.fb.nonNullable.group({
    group_index: [1, [Validators.required, Validators.min(1)]],
  });

  public groupOptions: { value: number; label: string }[] = [];

  public readonly isSubmitting = signal(false);

  public get title(): string {
    return `Group — ${this.data.teamName}`;
  }

  public ngOnInit(): void {
    const n = this.data.numberOfGroups;
    this.groupOptions = Array.from({ length: n }, (_, i) => ({
      value: i + 1,
      label: `Group ${i + 1}`,
    }));
    const initial = this.data.currentGroup != null && this.data.currentGroup >= 1 ? this.data.currentGroup : 1;
    this.form.patchValue({ group_index: initial });
    this.form.controls.group_index.setValidators([Validators.required, Validators.min(1), Validators.max(n)]);
    this.form.controls.group_index.updateValueAndValidity();
  }

  public save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.isSubmitting.set(true);
    this.tournamentTeamsService
      .updateTeamGroup(this.data.tournamentId, this.data.teamId, v.group_index)
      .pipe(
        finalize(() => {
          this.isSubmitting.set(false);
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: () => {
          this.messageService.success('Group updated.');
          this.dialogRef.close(true);
        },
        error: () => this.messageService.error('Could not update group.'),
      });
  }
}
