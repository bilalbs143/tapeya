import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { AutoComplete, type AutoCompleteCompleteEvent, type AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { of, Subscription } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';

import type { Country } from 'src/app/services/location.service';
import { LocationService } from 'src/app/services/location.service';
import type { Vendor, VendorSavePayload } from 'src/app/services/shop/vendor.service';
import { VendorService } from 'src/app/services/shop/vendor.service';
import { type UserSearchRow, UsersService } from 'src/app/services/users.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { toKebabCase } from 'src/app/shared/functions/slug.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageVendorDialogData {
  mode: 'create' | 'edit';
  vendor?: Vendor;
}

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
];

@Component({
  selector: 'app-manage-vendor-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    TablerIconsModule,
    CommonSharedModule,
    FormFieldComponent,
    InputText,
    InputNumber,
    Select,
    AutoComplete,
    Textarea,
  ],
  templateUrl: './manage-vendor-dialog.component.html',
})
export class ManageVendorDialogComponent implements OnInit, OnDestroy {
  public readonly data = injectDialogData<ManageVendorDialogData>();
  private readonly vendorService = inject(VendorService);
  private readonly usersService = inject(UsersService);
  private readonly locationService = inject(LocationService);
  private readonly destroyRef = inject(DestroyRef);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public countriesList: Country[] = [];
  public cities: { id: number; name: string }[] = [];
  public selectedUser: UserSearchRow | null = null;
  public userCandidates: UserSearchRow[] = [];
  public readonly userSearch = this.fb.nonNullable.control('');
  public readonly statusOptions = STATUS_OPTIONS;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Vendor' : 'Add Vendor';
  }

  public get isEdit(): boolean {
    return this.data.mode === 'edit';
  }

  public get userSelectDisabled(): boolean {
    return this.isEdit && !!this.data.vendor?.is_platform;
  }

  public ngOnInit(): void {
    this.initializeForm();
    this.loadCountries();
    this.sub.add(this.form.get('country')?.valueChanges.subscribe((countryName) => this.loadCitiesForCountry(countryName)));
    this.form
      .get('store_name')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        this.form.patchValue({ slug: toKebabCase(name ?? '') }, { emitEvent: false });
      });

    if (this.userSelectDisabled) {
      this.userSearch.disable({ emitEvent: false });
    }
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  private initializeForm(): void {
    const v = this.data.vendor;
    this.form = this.fb.group({
      user_id: [v?.user_id ?? 0, [Validators.required, Validators.min(1)]],
      store_name: [v?.store_name ?? '', [Validators.required, Validators.maxLength(255)]],
      slug: [v?.slug ?? '', [Validators.required]],
      description: [v?.description ?? ''],
      phone: [v?.phone ?? ''],
      email: [v?.email ?? '', [Validators.email]],
      address: [v?.address ?? ''],
      country: [v?.country ?? ''],
      city: [{ value: v?.city ?? '', disabled: !v?.country }],
      commission_rate: [v?.commission_rate ?? null, [Validators.min(0), Validators.max(100)]],
      default_shipping_amount: [v?.default_shipping_amount ?? 0, [Validators.min(0)]],
      status: [v?.status === 'approved' ? 'approved' : 'pending'],
    });

    if (v?.user) {
      this.selectedUser = {
        id: v.user.id,
        name: v.user.name,
        email: v.user.email,
        phone: v.user.phone,
        nickname: null,
      };
    }

    if (this.userSelectDisabled) {
      this.form.get('user_id')?.disable({ emitEvent: false });
    }

    if (this.isEdit) {
      this.form.get('status')?.disable({ emitEvent: false });
    }

    this.form.patchValue({ slug: toKebabCase(this.form.get('store_name')?.value ?? '') }, { emitEvent: false });
  }

  private loadCountries(): void {
    this.locationService.getCountries().subscribe({
      next: (res) => {
        this.countriesList = res.data ?? [];
        const countryName = this.form.get('country')?.value;
        if (countryName) {
          this.loadCitiesForCountry(countryName, false);
        }
      },
      error: () => (this.countriesList = []),
    });
  }

  private loadCitiesForCountry(countryName: string | null, clearCity = true): void {
    const cityControl = this.form.get('city');

    if (!countryName) {
      this.cities = [];
      if (clearCity) cityControl?.setValue('');
      cityControl?.disable();
      return;
    }

    const country = this.countriesList.find((c) => c.name === countryName);
    const code = country?.country_code;
    if (!code) {
      this.cities = [];
      if (clearCity) cityControl?.setValue('');
      cityControl?.disable();
      return;
    }

    if (clearCity) cityControl?.setValue('');
    this.locationService.getCities(code).subscribe({
      next: (res) => {
        this.cities = res.data ?? [];
        cityControl?.enable();
      },
      error: () => {
        this.cities = [];
        cityControl?.disable();
      },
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
    if (this.userSelectDisabled) return;
    this.usersService
      .adminUserSearch(event.query ?? '')
      .pipe(catchError(() => of({ data: [] as UserSearchRow[] })))
      .subscribe((res) => {
        this.userCandidates = res.data ?? [];
      });
  }

  public onUserSelected(event: AutoCompleteSelectEvent): void {
    if (this.userSelectDisabled) return;
    const user = event.value as UserSearchRow;
    if (!user?.id) return;
    this.selectedUser = user;
    this.form.patchValue({ user_id: user.id });
    this.userSearch.setValue('', { emitEvent: false });
    this.userCandidates = [];
  }

  public removeUser(): void {
    if (this.userSelectDisabled) return;
    this.selectedUser = null;
    this.form.patchValue({ user_id: 0 });
    this.userSearch.setValue('', { emitEvent: false });
    this.userCandidates = [];
  }

  public userSearchPlaceholder(): string {
    return this.selectedUser ? 'Search to replace…' : 'Search to assign…';
  }

  public onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const payload: VendorSavePayload = {
      user_id: Number(raw.user_id),
      store_name: String(raw.store_name).trim(),
      slug: (raw.slug ?? '').trim() || null,
      description: (raw.description ?? '').trim() || null,
      phone: (raw.phone ?? '').trim() || null,
      email: (raw.email ?? '').trim() || null,
      address: (raw.address ?? '').trim() || null,
      city: (raw.city ?? '').trim() || null,
      country: (raw.country ?? '').trim() || null,
      commission_rate:
        raw.commission_rate != null && String(raw.commission_rate).trim() !== '' ? Number(raw.commission_rate) : null,
      default_shipping_amount:
        raw.default_shipping_amount != null && String(raw.default_shipping_amount).trim() !== ''
          ? Number(raw.default_shipping_amount)
          : 0,
    };

    if (!this.isEdit) {
      payload.status = raw.status === 'approved' ? 'approved' : 'pending';
    }

    this.isSubmitting.set(true);
    const request$ =
      this.data.mode === 'create' ? this.vendorService.create(payload) : this.vendorService.update(this.data.vendor!.id, payload);

    request$
      .pipe(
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
