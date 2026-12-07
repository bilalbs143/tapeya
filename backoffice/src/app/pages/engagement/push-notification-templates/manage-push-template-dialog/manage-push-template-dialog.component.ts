import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { finalize } from 'rxjs/operators';

import { renderPushTemplate } from '../push-template-preview.util';

import { MessageService } from 'src/app/services/message.service';
import { type PushNotificationTemplate, PushNotificationService } from 'src/app/services/push-notification.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManagePushTemplateDialogData {
  template: PushNotificationTemplate;
}

@Component({
  selector: 'app-manage-push-template-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, InputText, Textarea, ToggleSwitch, CommonSharedModule, FormFieldComponent],
  templateUrl: './manage-push-template-dialog.component.html',
})
export class ManagePushTemplateDialogComponent {
  public readonly data = injectDialogData<ManagePushTemplateDialogData>();
  private readonly pushService = inject(PushNotificationService);
  private readonly messageService = inject(MessageService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public previewTitle = '';
  public previewBody = '';

  private readonly sampleData: Record<string, string>;

  constructor() {
    this.sampleData = { ...(this.data.template.sample_preview_data ?? {}) };
    this.form = this.fb.group({
      title_template: [this.data.template.title_template, [Validators.required, Validators.maxLength(255)]],
      body_template: [this.data.template.body_template, [Validators.required, Validators.maxLength(2000)]],
      is_active: [this.data.template.is_active],
    });

    this.updatePreview();
    this.form.valueChanges.subscribe(() => this.updatePreview());
  }

  public get availableVariables(): string[] {
    return this.data.template.available_variables ?? [];
  }

  public formatVariable(name: string): string {
    return `{{${name}}}`;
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
      .updateTemplate(this.data.template.id, {
        title_template: value.title_template.trim(),
        body_template: value.body_template.trim(),
        is_active: value.is_active,
      })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => this.messageService.error('Failed to save push notification template. Please try again.'),
      });
  }

  private updatePreview(): void {
    const value = this.form.getRawValue();
    this.previewTitle = renderPushTemplate(value.title_template ?? '', this.sampleData);
    this.previewBody = renderPushTemplate(value.body_template ?? '', this.sampleData);
  }
}
