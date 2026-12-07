import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { AutoComplete, type AutoCompleteCompleteEvent, type AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { of, Subscription } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';

import type { BrandPartner, BrandPartnerSavePayload, BrandPartnerStatus } from 'src/app/services/ad/brand-partner.service';
import { BrandPartnerService } from 'src/app/services/ad/brand-partner.service';
import { MediaService } from 'src/app/services/media.service';
import type { Brand } from 'src/app/services/shop/brand.service';
import { BrandService } from 'src/app/services/shop/brand.service';
import { type UserSearchRow, UsersService } from 'src/app/services/users.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { SHOP_BRAND_LOGO_ASPECT } from 'src/app/shared/constants/thumbnail.constants';
import { toKebabCase } from 'src/app/shared/functions/slug.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageBrandPartnerDialogData {
  mode: 'create' | 'edit';
  partner?: BrandPartner;
}

const STATUS_OPTIONS: { value: BrandPartnerStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'archived', label: 'Archived' },
];

@Component({
  selector: 'app-manage-brand-partner-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    TablerIconsModule,
    CommonSharedModule,
    FileUploadComponent,
    FormFieldComponent,
    InputText,
    Select,
    AutoComplete,
  ],
  templateUrl: './manage-brand-partner-dialog.component.html',
})
export class ManageBrandPartnerDialogComponent implements OnInit, OnDestroy {
  public readonly data = injectDialogData<ManageBrandPartnerDialogData>();
  private readonly brandPartnerService = inject(BrandPartnerService);
  private readonly brandService = inject(BrandService);
  private readonly usersService = inject(UsersService);
  private readonly mediaService = inject(MediaService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly logoAspect = SHOP_BRAND_LOGO_ASPECT;
  public readonly statusOptions = STATUS_OPTIONS;
  public selectedUser: UserSearchRow | null = null;
  public userCandidates: UserSearchRow[] = [];
  public readonly userSearch = this.fb.nonNullable.control('');
  public readonly shopBrandOptions = signal<{ label: string; value: number | null }[]>([{ label: 'None', value: null }]);

  private readonly originalLogo = this.data.partner?.logo_url ?? this.data.partner?.logo ?? null;
  private readonly originalHasLogo = !!this.originalLogo;
  private partnerId: number | null = this.data.partner?.id ?? null;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Brand Partner' : 'Add Brand Partner';
  }

  public ngOnInit(): void {
    this.initializeForm();
    this.loadShopBrands();
    this.sub.add(
      this.form.get('name')!.valueChanges.subscribe((name) => {
        this.form.patchValue({ slug: toKebabCase(name ?? '') }, { emitEvent: false });
      })
    );
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  private initializeForm(): void {
    const p = this.data.partner;
    this.form = this.fb.group({
      name: [p?.name ?? '', [Validators.required, Validators.maxLength(255)]],
      slug: [p?.slug ?? '', [Validators.required]],
      user_id: [p?.user_id ?? 0, [Validators.required, Validators.min(1)]],
      contact_email: [p?.contact_email ?? '', [Validators.email]],
      status: [p?.status ?? 'draft', [Validators.required]],
      shop_brand_id: [p?.shop_brand_id ?? null],
      logo: [this.originalLogo ? { files: [], existingUrls: [this.originalLogo] } : null],
    });

    if (p?.user) {
      this.selectedUser = {
        id: p.user.id,
        name: p.user.name,
        email: p.user.email,
        phone: p.user.phone ?? null,
        nickname: p.user.nickname,
      };
    }

    this.form.patchValue({ slug: toKebabCase(this.form.get('name')?.value ?? '') }, { emitEvent: false });
  }

  private loadShopBrands(): void {
    this.brandService.getList({ per_page: 100, page: 1 }).subscribe({
      next: (res) => {
        const brands = (res.data ?? []).map((b: Brand) => ({ label: b.name, value: b.id }));
        this.shopBrandOptions.set([{ label: 'None', value: null }, ...brands]);
      },
      error: () => this.shopBrandOptions.set([{ label: 'None', value: null }]),
    });
  }

  public userChipLabel(u: UserSearchRow): string {
    const nick = u.nickname?.trim();
    if (nick) return nick;
    return u.name?.trim() || `#${u.id}`;
  }

  public userOptionLabel(c: UserSearchRow): string {
    const tail = c.email || c.phone || c.nickname || `#${c.id}`;
    return `${c.name} — ${tail}`;
  }

  public onUserSearchComplete(event: AutoCompleteCompleteEvent): void {
    this.usersService
      .adminUserSearch(event.query ?? '')
      .pipe(catchError(() => of({ data: [] as UserSearchRow[] })))
      .subscribe((res) => {
        this.userCandidates = res.data ?? [];
      });
  }

  public onUserSelected(event: AutoCompleteSelectEvent): void {
    const user = event.value as UserSearchRow;
    if (!user?.id) return;
    this.selectedUser = user;
    this.form.patchValue({ user_id: user.id });
    this.userSearch.setValue('', { emitEvent: false });
    this.userCandidates = [];
  }

  public removeUser(): void {
    this.selectedUser = null;
    this.form.patchValue({ user_id: 0 });
    this.userSearch.setValue('', { emitEvent: false });
    this.userCandidates = [];
  }

  public userSearchPlaceholder(): string {
    return this.selectedUser ? 'Search to replace…' : 'Search to assign…';
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const payload: BrandPartnerSavePayload = {
      name: String(raw.name).trim(),
      slug: (raw.slug ?? '').trim() || null,
      user_id: Number(raw.user_id),
      contact_email: (raw.contact_email ?? '').trim() || null,
      status: raw.status as BrandPartnerStatus,
      shop_brand_id: raw.shop_brand_id != null && raw.shop_brand_id !== '' ? Number(raw.shop_brand_id) : null,
    };

    const logoValue = raw.logo as FileUploadValue | null;
    this.isSubmitting.set(true);
    const request$ =
      this.partnerId == null
        ? this.brandPartnerService.create(payload)
        : this.brandPartnerService.update(this.partnerId, payload);

    request$
      .pipe(
        switchMap((res) => {
          this.partnerId = res.data.id;
          return this.mediaService.applyField('brand-partner', res.data.id, 'logo', logoValue, this.originalHasLogo);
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
