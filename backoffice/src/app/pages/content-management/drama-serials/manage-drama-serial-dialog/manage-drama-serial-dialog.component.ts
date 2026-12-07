import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { finalize, switchMap } from 'rxjs/operators';

import type { DramaSerial } from 'src/app/services/drama-serial.service';
import { DramaSerialService } from 'src/app/services/drama-serial.service';
import { MediaService } from 'src/app/services/media.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { DRAMA_SERIAL_POSTER_UPLOAD_HINT } from 'src/app/shared/constants/thumbnail.constants';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageDramaSerialDialogData {
  mode: 'create' | 'edit';
  serial?: DramaSerial;
}

@Component({
  selector: 'app-manage-drama-serial-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CommonSharedModule, FileUploadComponent, FormFieldComponent, InputText, Textarea, ToggleSwitch],
  templateUrl: './manage-drama-serial-dialog.component.html',
})
export class ManageDramaSerialDialogComponent {
  public readonly data = injectDialogData<ManageDramaSerialDialogData>();
  private readonly serialService = inject(DramaSerialService);
  private readonly mediaService = inject(MediaService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly posterHint = DRAMA_SERIAL_POSTER_UPLOAD_HINT;
  private readonly originalHasPoster = !!this.data.serial?.poster;
  private serialId: number | null = this.data.serial?.id ?? null;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Drama Serial' : 'Add Drama Serial';
  }

  constructor() {
    const s = this.data.serial;
    this.form = this.fb.group({
      title: [s?.title ?? '', [Validators.required, Validators.maxLength(255)]],
      provider: [s?.provider ?? '', [Validators.required, Validators.maxLength(255)]],
      description: [s?.description ?? '', [Validators.maxLength(5000)]],
      is_active: [s?.is_active ?? true],
      poster: [s?.poster ? { files: [], existingUrls: [s.poster] } : null],
    });
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const posterVal = raw.poster as FileUploadValue | null;
    const payload = {
      title: raw.title.trim(),
      provider: raw.provider.trim(),
      description: raw.description?.trim() || null,
      is_active: raw.is_active ?? true,
    };

    this.isSubmitting.set(true);
    const request$ =
      this.serialId == null ? this.serialService.create(payload) : this.serialService.update(this.serialId, payload);

    request$
      .pipe(
        switchMap((res) => {
          this.serialId = res.data.id;
          return this.mediaService.applyField('drama-serial', res.data.id, 'poster', posterVal, this.originalHasPoster);
        }),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: (err: unknown) => {
          applyServerValidationErrors(this.form, err);
        },
      });
  }
}
