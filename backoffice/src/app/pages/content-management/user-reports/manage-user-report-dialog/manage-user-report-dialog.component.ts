import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Select } from 'primeng/select';
import { finalize } from 'rxjs/operators';

import type { UserReport, UserReportStatus } from 'src/app/services/user-report.service';
import { UserReportService } from 'src/app/services/user-report.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageUserReportDialogData {
  report: UserReport;
}

const REPORT_STATUS_OPTIONS: { value: UserReportStatus; label: string }[] = [
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'actioned', label: 'Actioned' },
];

@Component({
  selector: 'app-manage-user-report-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CommonSharedModule, FormFieldComponent, Select],
  templateUrl: './manage-user-report-dialog.component.html',
})
export class ManageUserReportDialogComponent {
  public readonly data = injectDialogData<ManageUserReportDialogData>();
  private readonly userReportService = inject(UserReportService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly emptyCell = EMPTY_CELL;
  public readonly statusOptions = REPORT_STATUS_OPTIONS;

  public get report(): UserReport {
    return this.data.report;
  }

  constructor() {
    this.form = this.fb.group({
      status: [this.report.status === 'open' ? 'reviewed' : this.report.status, [Validators.required]],
    });
  }

  public personLabel(person: UserReport['reporter']): string {
    if (!person) return this.emptyCell;
    return person.nickname || person.name || this.emptyCell;
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const status = this.form.getRawValue().status as UserReportStatus;
    this.isSubmitting.set(true);
    this.userReportService
      .update(this.report.id, { status })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => {
          // Validation/API errors are handled by the global error interceptor
        },
      });
  }
}
