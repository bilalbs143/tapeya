import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { finalize, switchMap } from 'rxjs/operators';

import { MediaService } from 'src/app/services/media.service';
import type { Category, SaveCategoryPayload } from 'src/app/services/shop/category.service';
import { CategoryService } from 'src/app/services/shop/category.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { SHOP_CATEGORY_IMAGE_ASPECT } from 'src/app/shared/constants/thumbnail.constants';
import { toKebabCase } from 'src/app/shared/functions/slug.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageCategoryDialogData {
  mode: 'create' | 'edit';
  category?: Category;
}

@Component({
  selector: 'app-manage-category-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    CommonSharedModule,
    FileUploadComponent,
    FormFieldComponent,
    InputText,
    InputNumber,
    Select,
    ToggleSwitch,
  ],
  templateUrl: './manage-category-dialog.component.html',
})
export class ManageCategoryDialogComponent implements OnInit {
  public readonly data = injectDialogData<ManageCategoryDialogData>();
  private readonly categoryService = inject(CategoryService);
  private readonly mediaService = inject(MediaService);
  private readonly destroyRef = inject(DestroyRef);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public parentOptions: { label: string; value: number | null }[] = [{ label: 'None', value: null }];
  public readonly imageAspect = SHOP_CATEGORY_IMAGE_ASPECT;

  private readonly originalHasImage = !!this.data.category?.image;
  private categoryId: number | null = this.data.category?.id ?? null;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Category' : 'Add Category';
  }

  public ngOnInit(): void {
    this.initializeForm();
    this.form
      .get('name')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        this.form.patchValue({ slug: toKebabCase(name) }, { emitEvent: false });
      });
    this.loadParentCategories();
  }

  private initializeForm(): void {
    const cat = this.data.category;
    this.form = this.fb.group({
      name: [cat?.name ?? '', [Validators.required, Validators.maxLength(255)]],
      slug: [cat?.slug ?? '', [Validators.required]],
      parent_id: [cat?.parent_id ?? null],
      sort_order: [cat?.sort_order ?? 0, [Validators.min(0)]],
      is_active: [cat?.is_active ?? true],
      image: [cat?.image ? { files: [], existingUrls: [cat.image] } : null],
    });
    this.form.patchValue({ slug: toKebabCase(this.form.get('name')?.value) }, { emitEvent: false });
  }

  private loadParentCategories(): void {
    this.categoryService.getList({ all: true, sort: 'sort_order' }).subscribe({
      next: (res) => {
        const list = res.data ?? [];
        const excludeId = this.data.category?.id;
        const parents = excludeId ? list.filter((c) => c.id !== excludeId) : list;
        this.parentOptions = [{ label: 'None', value: null }, ...parents.map((c) => ({ label: c.name, value: c.id }))];
      },
    });
  }

  public onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const payload: SaveCategoryPayload = {
      name: raw.name,
      slug: (raw.slug ?? '').trim(),
      parent_id: raw.parent_id != null && raw.parent_id !== '' ? Number(raw.parent_id) : null,
      sort_order: Number(raw.sort_order ?? 0),
      is_active: !!raw.is_active,
    };

    const imageValue = raw.image as FileUploadValue | null;

    this.isSubmitting.set(true);
    const request$ =
      this.categoryId == null ? this.categoryService.create(payload) : this.categoryService.update(this.categoryId, payload);

    request$
      .pipe(
        switchMap((res) => {
          this.categoryId = res.data.id;
          return this.mediaService.applyField('category', res.data.id, 'image', imageValue, this.originalHasImage);
        }),
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: (err: unknown) => {
          applyServerValidationErrors(this.form, err);
        },
      });
  }
}
