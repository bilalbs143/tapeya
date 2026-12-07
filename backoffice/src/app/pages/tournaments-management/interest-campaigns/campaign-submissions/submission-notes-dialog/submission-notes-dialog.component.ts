import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Textarea } from 'primeng/textarea';
import { finalize } from 'rxjs/operators';

import { type InterestSubmission, InterestSubmissionService } from 'src/app/services/interest-submission.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface SubmissionNotesDialogData {
  submission: InterestSubmission;
}

@Component({
  selector: 'app-submission-notes-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CommonSharedModule, FormFieldComponent, Textarea],
  templateUrl: './submission-notes-dialog.component.html',
})
export class SubmissionNotesDialogComponent {
  public readonly data = injectDialogData<SubmissionNotesDialogData>();
  private readonly submissionService = inject(InterestSubmissionService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public submitted = false;
  public readonly form = this.fb.nonNullable.group({
    notes: [this.data.submission.notes ?? '', [Validators.maxLength(5000)]],
  });
  public readonly isSubmitting = signal(false);

  public get title(): string {
    const name = this.data.submission.name?.trim();
    return name ? `Notes — ${name}` : 'Submission Notes';
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const notes = this.form.controls.notes.value.trim() || null;
    this.isSubmitting.set(true);
    this.submissionService
      .update(this.data.submission.id, { notes })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => undefined,
      });
  }
}
