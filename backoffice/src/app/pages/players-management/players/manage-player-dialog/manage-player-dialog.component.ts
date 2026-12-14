import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Subscription, of } from 'rxjs';
import { catchError, finalize, map, switchMap } from 'rxjs/operators';

import { EnumsService } from 'src/app/services/enums.service';
import { Country, LocationService } from 'src/app/services/location.service';
import { MediaService } from 'src/app/services/media.service';
import { MessageService } from 'src/app/services/message.service';
import type { CreatePlayerPayload } from 'src/app/services/players.service';
import { PlayersService } from 'src/app/services/players.service';
import type { User } from 'src/app/services/users.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { AvatarUploaderComponent } from 'src/app/shared/components/avatar-uploader/avatar-uploader.component';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { PHONE_PATTERN } from 'src/app/shared/constants/validation.constants';
import { formatCalendarDate, parseCalendarDate } from 'src/app/shared/functions/date-contract';
import { normalizeEnumValue } from 'src/app/shared/functions/enum.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManagePlayerDialogData {
  mode: 'create' | 'edit';
  user?: User;
}

export type ManagePlayerDialogResult = User | undefined;

@Component({
  selector: 'app-manage-player-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    ReactiveFormsModule,
    CommonSharedModule,
    TablerIconsModule,
    AvatarUploaderComponent,
    FormFieldComponent,
    InputText,
    Select,
    DatePicker,
  ],
  templateUrl: './manage-player-dialog.component.html',
})
export class ManagePlayerDialogComponent implements OnInit, OnDestroy {
  public readonly data = injectDialogData<ManagePlayerDialogData>();
  private readonly playersService = inject(PlayersService);
  private readonly mediaService = inject(MediaService);
  private readonly messageService = inject(MessageService);
  private readonly enumsService = inject(EnumsService);
  private readonly locationService = inject(LocationService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public countriesList: Country[] = [];
  public cities: { id: number; name: string }[] = [];

  public readonly playingRoleOptions$ = this.enumsService.getOptions('playing_role');
  public readonly bowlingStyleOptions$ = this.enumsService.getOptions('bowling_style');
  public readonly battingStyleOptions$ = this.enumsService.getOptions('batting_style');

  public readonly broadcastOptions: { value: boolean; label: string }[] = [
    { value: false, label: 'Not Allowed' },
    { value: true, label: 'Allowed (Go Live)' },
  ];

  public readonly officialOptions: { value: boolean; label: string }[] = [
    { value: false, label: 'Not Official' },
    { value: true, label: 'Official (Blue Tick)' },
  ];

  /** Tracks the cropped file chosen in the avatar uploader (null = remove). */
  public pendingAvatarFile: File | null | undefined = undefined;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Player' : 'Add Player';
  }

  public get currentAvatarUrl(): string | null | undefined {
    return this.data.user?.avatar_url;
  }

  /** Server-detected region — read-only (not profile country/city). */
  public get regionDisplay(): string {
    return this.data.user?.region?.trim() || EMPTY_CELL;
  }

  public ngOnInit(): void {
    this.initializeForm();
    this.loadCountries();
    this.sub.add(this.form.get('country')?.valueChanges.subscribe((countryName) => this.loadCitiesForCountry(countryName)));
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public onAvatarChange(file: File | null): void {
    this.pendingAvatarFile = file ?? null;
  }

  private initializeForm(): void {
    const u = this.data.user;
    this.form = this.fb.group({
      name: [u?.name ?? '', [Validators.required]],
      nickname: [
        u?.nickname ?? '',
        [Validators.required, Validators.maxLength(50), Validators.pattern(/^[A-Za-z]+(?:\s+[A-Za-z]+)*$/)],
      ],
      email: [u?.email ?? ''],
      phone: [u?.phone ?? '', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
      date_of_birth: [parseCalendarDate(u?.date_of_birth ?? null)],
      playing_role: [normalizeEnumValue(u?.playing_role_enum ?? undefined, '')],
      bowling_style: [normalizeEnumValue(u?.bowling_style_enum ?? undefined, '')],
      batting_style: [normalizeEnumValue(u?.batting_style_enum ?? undefined, '')],
      country: [u?.country ?? ''],
      city: [{ value: u?.city ?? '', disabled: !u?.country }],
      can_broadcast: [u?.can_broadcast ?? false],
      is_official: [u?.is_official ?? false],
    });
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
      if (clearCity) {
        cityControl?.setValue('');
      }
      cityControl?.disable();
      return;
    }

    const country = this.countriesList.find((c) => c.name === countryName);
    const code = country?.country_code;
    if (!code) {
      this.cities = [];
      if (clearCity) {
        cityControl?.setValue('');
      }
      cityControl?.disable();
      return;
    }

    if (clearCity) {
      cityControl?.setValue('');
    }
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

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const payload = this.buildPayload();
    this.isSubmitting.set(true);

    const req$ =
      this.data.mode === 'create'
        ? this.playersService.create(payload as CreatePlayerPayload)
        : this.playersService.update(this.data.user!.id, payload);

    req$
      .pipe(
        switchMap((res) =>
          this.mediaService.applyAvatarField('user', res.data.id, 'avatar', this.pendingAvatarFile, !!this.currentAvatarUrl).pipe(
            catchError(() => {
              this.messageService.error('Player saved, but the avatar could not be updated.');
              return of(undefined);
            }),
            map(() => res)
          )
        ),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: (res) => this.dialogRef.close(res.data),
        error: () => undefined,
      });
  }

  private buildPayload(): Record<string, unknown> {
    const raw = this.form.getRawValue();
    return {
      name: raw.name,
      nickname: raw.nickname,
      email: raw.email || null,
      phone: raw.phone,
      date_of_birth: formatCalendarDate(raw.date_of_birth) || null,
      playing_role: raw.playing_role || null,
      bowling_style: raw.bowling_style || null,
      batting_style: raw.batting_style || null,
      country: raw.country || null,
      city: raw.city || null,
      can_broadcast: !!raw.can_broadcast,
      is_official: !!raw.is_official,
    };
  }
}
