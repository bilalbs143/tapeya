import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';
import { finalize } from 'rxjs/operators';

import { MessageService } from 'src/app/services/message.service';
import { PushNotificationService } from 'src/app/services/push-notification.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

@Component({
  selector: 'app-send-notification-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, InputText, Textarea, CommonSharedModule, FormFieldComponent],
  templateUrl: './send-notification-dialog.component.html',
})
export class SendNotificationDialogComponent {
  private readonly pushService = inject(PushNotificationService);
  private readonly messageService = inject(MessageService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;

  constructor() {
    this.form = this.fb.group({
      title: ['', [Validators.required, Validators.maxLength(100)]],
      body: ['', [Validators.required, Validators.maxLength(200)]],
      image_url: ['', [Validators.maxLength(2048)]],
    });
  }

  public submit(): void {
    this.submitted = true;
    if (this.form.invalid || this.isSubmitting()) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSubmitting.set(true);
    const value = this.form.getRawValue();

    this.pushService
      .send({
        title: value.title.trim(),
        body: value.body.trim(),
        image_url: value.image_url?.trim() || null,
      })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => this.messageService.error('Failed to send push notification. Please try again.'),
      });
  }
}
