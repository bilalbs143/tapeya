import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Select } from 'primeng/select';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import type { SupportMessage, SupportMessageStatus } from 'src/app/services/support-message.service';
import { SupportMessageService } from 'src/app/services/support-message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageSupportMessageDialogData {
  message: SupportMessage;
}

@Component({
  selector: 'app-manage-support-message-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AsyncPipe, ReactiveFormsModule, Select, CommonSharedModule, FormFieldComponent],
  templateUrl: './manage-support-message-dialog.component.html',
})
export class ManageSupportMessageDialogComponent {
  public readonly data = injectDialogData<ManageSupportMessageDialogData>();
  private readonly supportMessageService = inject(SupportMessageService);
  private readonly enumsService = inject(EnumsService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly emptyCell = EMPTY_CELL;
  public statusOptions$: Observable<EnumOption[]> = this.enumsService.getOptions('support_message_status');

  public get message(): SupportMessage {
    return this.data.message;
  }

  constructor() {
    this.form = this.fb.group({
      status: [this.message.status, [Validators.required]],
    });
  }

  public submitterLabel(): string {
    return this.message.user?.name || this.message.name || this.emptyCell;
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const status = this.form.getRawValue().status as SupportMessageStatus;
    this.isSubmitting.set(true);
    this.supportMessageService
      .update(this.message.id, { status })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => {
          // Validation/API errors are handled by the global error interceptor
        },
      });
  }
}
