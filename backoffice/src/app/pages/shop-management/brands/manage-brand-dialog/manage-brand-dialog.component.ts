import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { finalize, switchMap } from 'rxjs/operators';

import { MediaService } from 'src/app/services/media.service';
import type { Brand, SaveBrandPayload } from 'src/app/services/shop/brand.service';
import { BrandService } from 'src/app/services/shop/brand.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { SHOP_BRAND_LOGO_ASPECT } from 'src/app/shared/constants/thumbnail.constants';
import { toKebabCase } from 'src/app/shared/functions/slug.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageBrandDialogData {
  mode: 'create' | 'edit';
  brand?: Brand;
}

@Component({
  selector: 'app-manage-brand-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    CommonSharedModule,
    FileUploadComponent,
    FormFieldComponent,
    InputText,
    InputNumber,
    ToggleSwitch,
  ],
  templateUrl: './manage-brand-dialog.component.html',
})
export class ManageBrandDialogComponent {
  public readonly data = injectDialogData<ManageBrandDialogData>();
  private readonly brandService = inject(BrandService);
  private readonly mediaService = inject(MediaService);
  private readonly destroyRef = inject(DestroyRef);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public readonly logoAspect = SHOP_BRAND_LOGO_ASPECT;

  private readonly originalHasLogo = !!this.data.brand?.logo;
  private brandId: number | null = this.data.brand?.id ?? null;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Brand' : 'Add Brand';
  }

  constructor() {
    this.initializeForm();
    this.form
      .get('name')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        this.form.patchValue({ slug: toKebabCase(name) }, { emitEvent: false });
      });
  }

  private initializeForm(): void {
    const brand = this.data.brand;
    this.form = this.fb.group({
      name: [brand?.name ?? '', [Validators.required, Validators.maxLength(255)]],
      slug: [brand?.slug ?? '', [Validators.required]],
      sort_order: [brand?.sort_order ?? 0, [Validators.min(0)]],
      is_active: [brand?.is_active ?? true],
      logo: [brand?.logo ? { files: [], existingUrls: [brand.logo] } : null],
    });
    this.form.patchValue({ slug: toKebabCase(this.form.get('name')?.value) }, { emitEvent: false });
  }

  public onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const payload: SaveBrandPayload = {
      name: raw.name,
      slug: (raw.slug ?? '').trim(),
      sort_order: Number(raw.sort_order ?? 0),
      is_active: !!raw.is_active,
    };

    const logoValue = raw.logo as FileUploadValue | null;

    this.isSubmitting.set(true);
    const request$ = this.brandId == null ? this.brandService.create(payload) : this.brandService.update(this.brandId, payload);

    request$
      .pipe(
        switchMap((res) => {
          this.brandId = res.data.id;
          return this.mediaService.applyField('brand', res.data.id, 'logo', logoValue, this.originalHasLogo);
        }),
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => this.dialogRef.close(true),
        // 422 → fields; other statuses → global interceptor toast.
        error: (err: unknown) => {
          applyServerValidationErrors(this.form, err);
        },
      });
  }
}
