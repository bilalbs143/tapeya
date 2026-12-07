import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Textarea } from 'primeng/textarea';

import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface VendorReasonDialogData {
  title: string;
  message: string;
  confirmText: string;
  reasonLabel?: string;
  reasonRequired?: boolean;
}

@Component({
  selector: 'app-vendor-reason-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CommonSharedModule, FormFieldComponent, Textarea],
  templateUrl: './vendor-reason-dialog.component.html',
})
export class VendorReasonDialogComponent {
  public readonly data = injectDialogData<VendorReasonDialogData>();
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public submitted = false;

  public readonly form = this.fb.group({
    reason: ['', this.data.reasonRequired ? [Validators.required, Validators.maxLength(500)] : [Validators.maxLength(500)]],
  });

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const reason = String(this.form.value.reason ?? '').trim();
    this.dialogRef.close(reason);
  }
}
