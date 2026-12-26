import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { type Observable, of } from 'rxjs';
import { catchError, finalize, map, switchMap } from 'rxjs/operators';

import { AwardColorPickerComponent } from '../award-color/award-color-picker.component';
import { AwardIconPickerComponent } from '../award-icon/award-icon-picker.component';
import { AUTOMATIC_ICON, type AwardIconValue, iconPayload } from '../award-icon/award-icons';

import {
  type AwardCategory,
  type AwardDecisionMode,
  type AwardShowDetail,
  AwardShowService,
  toastAwardError,
} from 'src/app/services/award-show.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MediaService } from 'src/app/services/media.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageAwardCategoryDialogData {
  showId: number;
  category?: AwardCategory;
  /** Decision modes the API currently allows for a new category. */
  allowedModes: AwardDecisionMode[];
  canChangeDecisionMode: boolean;
}

/** Add / edit a category. Closes with the refreshed show detail. */
@Component({
  selector: 'app-manage-award-category-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    ReactiveFormsModule,
    CommonSharedModule,
    FormFieldComponent,
    FileUploadComponent,
    AwardColorPickerComponent,
    AwardIconPickerComponent,
    InputText,
    Textarea,
    Select,
  ],
  templateUrl: './manage-award-category-dialog.component.html',
})
export class ManageAwardCategoryDialogComponent {
  public readonly data = injectDialogData<ManageAwardCategoryDialogData>();
  private readonly showService = inject(AwardShowService);
  private readonly enumsService = inject(EnumsService);
  private readonly messageService = inject(MessageService);
  private readonly mediaService = inject(MediaService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public readonly isEdit = !!this.data.category;
  public readonly title = this.isEdit ? 'Edit Category' : 'Add Category';
  public readonly isSubmitting = signal(false);
  public submitted = false;

  public readonly modeOptions$ = this.enumsService
    .getOptions('award_decision_mode')
    .pipe(
      map((opts) => (this.isEdit ? opts : opts.filter((o) => this.data.allowedModes.includes(o.value as AwardDecisionMode))))
    );

  public readonly form = this.fb.nonNullable.group({
    title: [this.data.category?.title ?? '', [Validators.required, Validators.maxLength(191)]],
    description: [this.data.category?.description ?? '', [Validators.maxLength(2000)]],
    decision_mode: [
      {
        value: this.data.category?.decision_mode ?? this.data.allowedModes[0] ?? 'fan_vote',
        disabled: this.isEdit && !this.data.canChangeDecisionMode,
      },
      [Validators.required],
    ],
    /** Holds the whole choice; named after the field the API reports a bad upload on. */
    icon_svg: this.fb.nonNullable.control<AwardIconValue>(
      this.data.category ? { icon: this.data.category.icon, svg: this.data.category.icon_svg } : AUTOMATIC_ICON
    ),
    color: this.fb.control<string | null>(this.data.category?.color ?? null),
    stage_artwork: this.fb.control<FileUploadValue | null>(
      this.data.category?.stage_artwork_url ? { files: [], existingUrls: [this.data.category.stage_artwork_url] } : null
    ),
  });
  private readonly hadArtwork = !!this.data.category?.stage_artwork_url;

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const payload = {
      title: v.title.trim(),
      description: v.description.trim() || null,
      ...iconPayload(v.icon_svg),
      color: v.color,
      ...(this.form.controls.decision_mode.enabled ? { decision_mode: v.decision_mode } : {}),
    };
    const { category, showId } = this.data;
    const save$: Observable<{ show: AwardShowDetail; id: number }> = category
      ? this.showService.updateCategory(category.id, payload).pipe(map(({ data }) => ({ show: data, id: category.id })))
      : this.showService.createCategory(showId, payload).pipe(map(({ data }) => ({ show: data, id: data.created_id })));

    const artwork = v.stage_artwork;
    const artworkChanged = MediaService.fieldChanged(artwork, this.hadArtwork);

    this.isSubmitting.set(true);
    save$
      .pipe(
        switchMap(({ show, id }) => (artworkChanged ? this.applyArtwork(show, id, artwork) : of({ data: show }))),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: (res: { data: AwardShowDetail }) => this.dialogRef.close(res.data),
        error: (err: unknown) => {
          if (!applyServerValidationErrors(this.form, err)) toastAwardError(this.messageService, err);
        },
      });
  }

  /** Upload or remove the artwork once the category exists. The category is saved even if this fails. */
  private applyArtwork(
    show: AwardShowDetail,
    categoryId: number,
    value: FileUploadValue | null
  ): Observable<{ data: AwardShowDetail }> {
    return this.mediaService.applyField('award-category', categoryId, 'stage_artwork', value, this.hadArtwork).pipe(
      switchMap(() => this.showService.getById(this.data.showId)),
      catchError((err: unknown) => {
        toastAwardError(this.messageService, err);
        return of({ data: show });
      })
    );
  }
}
