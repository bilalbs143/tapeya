import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Observable, of } from 'rxjs';
import { catchError, finalize, map, switchMap } from 'rxjs/operators';

import {
  type AwardShowDetail,
  AwardShowService,
  type AwardSponsor,
  type AwardSponsorPayload,
  toastAwardError,
} from 'src/app/services/award-show.service';
import { MediaService } from 'src/app/services/media.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageAwardSponsorDialogData {
  show: AwardShowDetail;
  sponsor?: AwardSponsor;
}

/** p-select treats `null` as "nothing picked", so whole-show scope uses 0 in the form. */
const WHOLE_SHOW = 0;

/** Add / edit a sponsor (+ logo). Closes with the refreshed show detail. */
@Component({
  selector: 'app-manage-award-sponsor-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CommonSharedModule, FormFieldComponent, FileUploadComponent, InputText, Select],
  templateUrl: './manage-award-sponsor-dialog.component.html',
})
export class ManageAwardSponsorDialogComponent {
  public readonly data = injectDialogData<ManageAwardSponsorDialogData>();
  private readonly showService = inject(AwardShowService);
  private readonly mediaService = inject(MediaService);
  private readonly messageService = inject(MessageService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public readonly isEdit = !!this.data.sponsor;
  public readonly title = this.isEdit ? 'Edit Sponsor' : 'Add Sponsor';
  public readonly isSubmitting = signal(false);
  public submitted = false;

  public readonly scopeOptions: { value: number; label: string }[] = [
    { value: WHOLE_SHOW, label: 'Whole Show' },
    ...this.data.show.categories.map((c) => ({ value: c.id, label: `Category: ${c.title}` })),
  ];

  public readonly form = this.fb.group({
    name: [this.data.sponsor?.name ?? '', [Validators.required, Validators.maxLength(191)]],
    url: [this.data.sponsor?.url ?? '', [Validators.maxLength(2048), Validators.pattern(/^https?:\/\/\S+$/i)]],
    category_id: [this.data.sponsor?.category_id ?? WHOLE_SHOW],
    logo: [
      (this.data.sponsor?.logo_url ? { files: [], existingUrls: [this.data.sponsor.logo_url] } : null) as FileUploadValue | null,
    ],
  });

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const payload: AwardSponsorPayload = {
      name: (v.name ?? '').trim(),
      url: (v.url ?? '').trim() || null,
      category_id: v.category_id || null,
    };
    const sponsor = this.data.sponsor;
    const hadLogo = !!sponsor?.logo_url;
    const logo = v.logo;
    const logoChanged = MediaService.fieldChanged(logo, hadLogo);
    const save$: Observable<{ show: AwardShowDetail; id: number }> = sponsor
      ? this.showService.updateSponsor(sponsor.id, payload).pipe(map(({ data }) => ({ show: data, id: sponsor.id })))
      : this.showService.createSponsor(this.data.show.id, payload).pipe(map(({ data }) => ({ show: data, id: data.created_id })));

    this.isSubmitting.set(true);
    save$
      .pipe(
        switchMap(({ show, id }): Observable<{ data: AwardShowDetail }> => {
          if (!logoChanged) return of({ data: show });
          return this.mediaService.applyField('award-sponsor', id, 'logo', logo, hadLogo).pipe(
            switchMap(() => this.showService.getById(this.data.show.id)),
            // The sponsor itself is saved — close with it rather than invite a duplicate on retry.
            catchError((err: unknown) => {
              toastAwardError(this.messageService, err);
              return of({ data: show });
            })
          );
        }),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: (res) => this.dialogRef.close(res.data),
        error: (err: unknown) => {
          if (!applyServerValidationErrors(this.form, err)) toastAwardError(this.messageService, err);
        },
      });
  }
}
