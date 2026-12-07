import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Editor, NgxEditorComponent, NgxEditorMenuComponent, type Toolbar } from 'ngx-editor';
import { DatePicker } from 'primeng/datepicker';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { map, Observable } from 'rxjs';
import { finalize, switchMap } from 'rxjs/operators';

import type { EnumOption } from 'src/app/services/enums.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MediaService } from 'src/app/services/media.service';
import type { Brand } from 'src/app/services/shop/brand.service';
import { BrandService } from 'src/app/services/shop/brand.service';
import type { Category } from 'src/app/services/shop/category.service';
import { CategoryService } from 'src/app/services/shop/category.service';
import type { Product, ProductSavePayload } from 'src/app/services/shop/product.service';
import { ProductService } from 'src/app/services/shop/product.service';
import type { Vendor } from 'src/app/services/shop/vendor.service';
import { VendorService } from 'src/app/services/shop/vendor.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import {
  FileUploadComponent,
  fileUploadRequired,
  type FileUploadValue,
} from 'src/app/shared/components/file-upload/file-upload.component';
import { NGX_EDITOR_TOOLBAR } from 'src/app/shared/constants/editor.constants';
import { SHOP_PRODUCT_IMAGES_ASPECT } from 'src/app/shared/constants/thumbnail.constants';
import { formatInstant } from 'src/app/shared/functions/date-contract';
import { toKebabCase } from 'src/app/shared/functions/slug.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageProductDialogData {
  mode: 'create' | 'edit';
  product?: Product;
}

@Component({
  selector: 'app-manage-product-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    ReactiveFormsModule,
    CommonSharedModule,
    NgxEditorComponent,
    NgxEditorMenuComponent,
    FileUploadComponent,
    FormFieldComponent,
    InputText,
    InputNumber,
    Select,
    ToggleSwitch,
    DatePicker,
  ],
  templateUrl: './manage-product-dialog.component.html',
})
export class ManageProductDialogComponent implements OnInit, OnDestroy {
  public readonly data = injectDialogData<ManageProductDialogData>();
  private readonly productService = inject(ProductService);
  private readonly mediaService = inject(MediaService);
  private readonly brandService = inject(BrandService);
  private readonly categoryService = inject(CategoryService);
  private readonly vendorService = inject(VendorService);
  private readonly enumsService = inject(EnumsService);
  private readonly destroyRef = inject(DestroyRef);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  /** Full image URLs the product had when the dialog was opened (for diffing on update). */
  private readonly originalImageUrls: string[] = this.data.product?.images?.map((img) => img.path) ?? [];
  private productId: number | null = this.data.product?.id ?? null;

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public readonly productImagesAspect = SHOP_PRODUCT_IMAGES_ASPECT;
  public brandOptions: { label: string; value: number }[] = [];
  public categoryOptions: { label: string; value: number }[] = [];
  public vendorOptions: { label: string; value: number }[] = [];
  public discountTypeOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('product_discount_type')
    .pipe(map((opts) => [{ value: '', label: 'None' }, ...opts]));
  public editor!: Editor;
  public toolbar: Toolbar = NGX_EDITOR_TOOLBAR;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Product' : 'Add Product';
  }

  public ngOnInit(): void {
    this.editor = new Editor();
    this.initializeForm();
    this.form
      .get('name')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        this.form.patchValue({ slug: toKebabCase(name) }, { emitEvent: false });
      });
    this.loadBrands();
    this.loadCategories();
    this.loadVendors();
  }

  public ngOnDestroy(): void {
    this.editor.destroy();
  }

  private initializeForm(): void {
    const p = this.data.product;
    this.form = this.fb.group({
      name: [p?.name ?? '', [Validators.required, Validators.maxLength(255)]],
      slug: [p?.slug ?? '', [Validators.required]],
      description: [p?.description ?? '', [Validators.required]],
      price: [p?.price ?? 0, [Validators.required, Validators.min(0)]],
      brand_id: [p?.brand_id ?? null, [Validators.required]],
      category_id: [p?.category_id ?? null, [Validators.required]],
      vendor_id: [p?.vendor_id ?? null, [Validators.required]],
      stock_quantity: [p?.stock_quantity ?? 0, [Validators.required, Validators.min(0)]],
      low_stock_threshold: [p?.low_stock_threshold ?? 5, [Validators.required, Validators.min(0)]],
      is_active: [p?.is_active ?? true],
      is_featured: [p?.is_featured ?? false],
      is_popular: [p?.is_popular ?? false],
      is_special_offer: [p?.is_special_offer ?? false],
      images: [
        p?.images?.length ? ({ files: [], existingUrls: p.images.map((img) => img.path) } as FileUploadValue) : null,
        [fileUploadRequired],
      ],
      discount_type: [p?.discount_type ?? ''],
      discount_value: [p?.discount_value ?? null, [Validators.min(0)]],
      discount_starts_at_date: [this.parseDateTimeToDate(p?.discount_starts_at)],
      discount_starts_at_time: [this.parseDateTimeToTime(p?.discount_starts_at)],
      discount_ends_at_date: [this.parseDateTimeToDate(p?.discount_ends_at)],
      discount_ends_at_time: [this.parseDateTimeToTime(p?.discount_ends_at)],
    });
    this.form.patchValue({ slug: toKebabCase(this.form.get('name')?.value) }, { emitEvent: false });
    this.applyDiscountValidators(this.form.get('discount_type')?.value);
    this.form.get('discount_type')?.valueChanges.subscribe((type) => this.applyDiscountValidators(type));
  }

  /** When discount type is selected, require value (number min 0) and start/end dates. When cleared, clear discount fields. */
  private applyDiscountValidators(discountType: string | null): void {
    const hasDiscount = !!discountType;
    const valueValidators = hasDiscount ? [Validators.required, Validators.min(0)] : [Validators.min(0)];
    const dateValidators = hasDiscount ? [Validators.required] : [];
    this.form.get('discount_value')?.setValidators(valueValidators);
    this.form.get('discount_starts_at_date')?.setValidators(dateValidators);
    this.form.get('discount_starts_at_time')?.setValidators(dateValidators);
    this.form.get('discount_ends_at_date')?.setValidators(dateValidators);
    this.form.get('discount_ends_at_time')?.setValidators(dateValidators);
    if (!hasDiscount) {
      this.form.patchValue(
        {
          discount_value: null,
          discount_starts_at_date: null,
          discount_starts_at_time: '',
          discount_ends_at_date: null,
          discount_ends_at_time: '',
        },
        { emitEvent: false }
      );
    }
    this.form.get('discount_value')?.updateValueAndValidity({ emitEvent: false });
    this.form.get('discount_starts_at_date')?.updateValueAndValidity({ emitEvent: false });
    this.form.get('discount_starts_at_time')?.updateValueAndValidity({ emitEvent: false });
    this.form.get('discount_ends_at_date')?.updateValueAndValidity({ emitEvent: false });
    this.form.get('discount_ends_at_time')?.updateValueAndValidity({ emitEvent: false });
  }

  /** Parse API datetime string (YYYY-MM-DDTHH:mm or ISO) to Date for datepicker, or null. */
  private parseDateTimeToDate(value: string | null | undefined): Date | null {
    if (!value) return null;
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }

  /** Parse API datetime string to time input value HH:mm. */
  private parseDateTimeToTime(value: string | null | undefined): string {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    const h = d.getHours().toString().padStart(2, '0');
    const m = d.getMinutes().toString().padStart(2, '0');
    return `${h}:${m}`;
  }

  /** Build API instant from date picker date and time input (HH:mm), local → UTC ISO. */
  public toDateTimeString(date: Date | null, time: string | null): string {
    if (!date || !time) return '';
    const [h = '0', m = '0'] = (time ?? '').split(':');
    const d = new Date(date);
    d.setHours(parseInt(h, 10), parseInt(m, 10), 0, 0);
    return formatInstant(d) ?? '';
  }

  public get hasDiscountTypeSelected(): boolean {
    return !!this.form.get('discount_type')?.value;
  }

  private loadBrands(): void {
    this.brandService.getList({ all: true, sort: 'name' }).subscribe({
      next: (res) => {
        this.brandOptions = (res.data ?? []).map((b: Brand) => ({ label: b.name, value: b.id }));
      },
    });
  }

  private loadCategories(): void {
    this.categoryService.getList({ all: true, sort: 'sort_order' }).subscribe({
      next: (res) => {
        this.categoryOptions = (res.data ?? []).map((c: Category) => ({ label: c.name, value: c.id }));
      },
    });
  }

  private loadVendors(): void {
    this.vendorService.getList({ all: true, sort: 'store_name' }).subscribe({
      next: (res) => {
        const vendors = res.data ?? [];
        this.vendorOptions = vendors.map((v: Vendor) => ({
          label: `${v.store_name}${v.is_platform ? ' (Platform)' : ''}`,
          value: v.id,
        }));
        if (this.data.mode === 'create' && !this.form.get('vendor_id')?.value) {
          const platform = vendors.find((v) => v.is_platform);
          const defaultId = platform?.id ?? vendors[0]?.id ?? null;
          if (defaultId != null) {
            this.form.patchValue({ vendor_id: defaultId }, { emitEvent: false });
          }
        }
      },
    });
  }

  public onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const startsAt = raw.discount_type ? this.toDateTimeString(raw.discount_starts_at_date, raw.discount_starts_at_time) : '';
    const endsAt = raw.discount_type ? this.toDateTimeString(raw.discount_ends_at_date, raw.discount_ends_at_time) : '';
    const payload: ProductSavePayload = {
      name: raw.name,
      slug: (raw.slug ?? '').trim(),
      description: raw.description ?? '',
      price: Number(raw.price),
      brand_id: Number(raw.brand_id),
      category_id: Number(raw.category_id),
      vendor_id: Number(raw.vendor_id),
      stock_quantity: Number(raw.stock_quantity ?? 0),
      low_stock_threshold: Number(raw.low_stock_threshold ?? 5),
      is_active: !!raw.is_active,
      is_featured: !!raw.is_featured,
      is_popular: !!raw.is_popular,
      is_special_offer: !!raw.is_special_offer,
      discount_type: raw.discount_type || null,
      discount_value: raw.discount_type && raw.discount_value != null ? Number(raw.discount_value) : null,
      discount_starts_at: startsAt || null,
      discount_ends_at: endsAt || null,
    };
    const imagesValue = raw.images as FileUploadValue | null;

    this.isSubmitting.set(true);
    const request$ =
      this.productId == null ? this.productService.create(payload) : this.productService.update(this.productId, payload);

    request$
      .pipe(
        switchMap((res) => {
          this.productId = res.data.id;
          return this.mediaService.applyMultipleField('product', res.data.id, 'images', imagesValue, this.originalImageUrls);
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
