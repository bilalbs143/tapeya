import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { AutoComplete, type AutoCompleteCompleteEvent, type AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { DatePicker } from 'primeng/datepicker';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { RadioButton } from 'primeng/radiobutton';
import { Select } from 'primeng/select';
import { forkJoin, of, Subscription } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';

import { EnumsService } from 'src/app/services/enums.service';
import { type Country, LocationService } from 'src/app/services/location.service';
import { MediaService } from 'src/app/services/media.service';
import { MessageService } from 'src/app/services/message.service';
import type { Tournament, TournamentUpdatePayload } from 'src/app/services/tournaments.service';
import { TournamentsService } from 'src/app/services/tournaments.service';
import { UsersService, type UserSearchRow } from 'src/app/services/users.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import {
  TOURNAMENT_COVER_IMAGE_UPLOAD_HINT,
  TOURNAMENT_DISPLAY_IMAGE_UPLOAD_HINT,
} from 'src/app/shared/constants/thumbnail.constants';
import { formatCalendarDate, parseCalendarDate } from 'src/app/shared/functions/date-contract';
import { normalizeEnumValue } from 'src/app/shared/functions/enum.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

function tournamentDateOrderValidator(group: AbstractControl): ValidationErrors | null {
  const start = group.get('start_date')?.value;
  const end = group.get('end_date')?.value;
  if (!(start instanceof Date) || !(end instanceof Date)) {
    return null;
  }
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  return e < s ? { dateOrder: true } : null;
}

function organizerRequiredValidator(control: AbstractControl): ValidationErrors | null {
  const v = control.value;
  if (v == null || v === '') {
    return { required: true };
  }
  if (typeof v !== 'object' || !('id' in v) || typeof (v as { id: unknown }).id !== 'number') {
    return { required: true };
  }
  return null;
}

export type OrganizerOption = UserSearchRow;

export interface ManageTournamentDialogData {
  mode: 'create' | 'edit';
  tournament?: Tournament;
}

@Component({
  selector: 'app-manage-tournament-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    ReactiveFormsModule,
    CommonSharedModule,
    FileUploadComponent,
    FormFieldComponent,
    InputText,
    InputNumber,
    Select,
    DatePicker,
    AutoComplete,
    RadioButton,
    TablerIconsModule,
  ],
  templateUrl: './manage-tournament-dialog.component.html',
})
export class ManageTournamentDialogComponent implements OnInit, OnDestroy {
  public readonly data = injectDialogData<ManageTournamentDialogData>();
  private readonly tournamentsService = inject(TournamentsService);
  private readonly mediaService = inject(MediaService);
  private readonly usersService = inject(UsersService);
  private readonly locationService = inject(LocationService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);
  private readonly enumsService = inject(EnumsService);
  private readonly messageService = inject(MessageService);
  private readonly sub = new Subscription();

  private readonly originalHasDisplayImage = !!this.data.tournament?.display_image;
  private readonly originalHasCoverImage = !!this.data.tournament?.cover_image;
  private tournamentId: number | null = this.data.tournament?.id ?? null;

  public form!: FormGroup;
  public readonly organizerSearch = this.fb.nonNullable.control('');
  public organizerOptions: OrganizerOption[] = [];
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly displayImageHint = TOURNAMENT_DISPLAY_IMAGE_UPLOAD_HINT;
  public readonly coverImageHint = TOURNAMENT_COVER_IMAGE_UPLOAD_HINT;
  public countriesList: Country[] = [];
  public cities: { id: number; name: string }[] = [];
  public readonly tournamentTypeOptions$ = this.enumsService.getOptions('tournament_type');
  public readonly groupModeOptions$ = this.enumsService.getOptions('group_mode');
  public readonly statusOptions$ = this.enumsService.getOptions('status');

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Tournament' : 'Add Tournament';
  }

  public get isEdit(): boolean {
    return this.data.mode === 'edit';
  }

  public get isGroupWise(): boolean {
    return this.form?.get('group_mode')?.value === 'group_wise';
  }

  public get selectedOrganizer(): OrganizerOption | null {
    const v = this.form?.get('organizer')?.value;
    if (v && typeof v === 'object' && 'id' in v && typeof (v as OrganizerOption).id === 'number') {
      return v as OrganizerOption;
    }
    return null;
  }

  constructor() {
    this.initializeForm();
  }

  public ngOnInit(): void {
    this.loadCountries();
    this.sub.add(this.form.get('country')?.valueChanges.subscribe((countryName) => this.loadCitiesForCountry(countryName)));
    this.onOrganizerSearchComplete({ originalEvent: new Event('init'), query: '' });
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public organizerChipLabel(org: OrganizerOption): string {
    return org.nickname || org.name || `#${org.id}`;
  }

  public organizerOptionLabel(opt: OrganizerOption): string {
    const base = opt.nickname || opt.name;
    return opt.phone ? `${base} (${opt.phone})` : base;
  }

  public onOrganizerSearchComplete(event: AutoCompleteCompleteEvent): void {
    this.usersService
      .adminUserSearch(event.query ?? '')
      .pipe(catchError(() => of({ data: [] as OrganizerOption[] })))
      .subscribe({
        next: (res) => {
          const hasDisplayName = (opt: OrganizerOption): boolean => (opt.nickname || opt.name || '').toString().trim().length > 0;
          this.organizerOptions = (res.data ?? []).filter(hasDisplayName);
          const org = this.selectedOrganizer;
          if (org && hasDisplayName(org) && !this.organizerOptions.some((o) => o.id === org.id)) {
            this.organizerOptions = [org, ...this.organizerOptions];
          }
        },
        error: () => (this.organizerOptions = []),
      });
  }

  public onOrganizerSelected(event: AutoCompleteSelectEvent): void {
    const org = event.value as OrganizerOption;
    this.form.patchValue({ organizer: org });
    this.organizerSearch.setValue('', { emitEvent: false });
  }

  public removeOrganizer(): void {
    this.form.patchValue({ organizer: null });
    this.organizerSearch.setValue('', { emitEvent: false });
  }

  public organizerSearchPlaceholder(): string {
    return this.selectedOrganizer ? 'Search to replace…' : 'Search by Nickname or Phone...';
  }

  private loadCountries(): void {
    this.locationService.getCountries().subscribe({
      next: (res) => {
        this.countriesList = res.data ?? [];
        const countryName = this.form.get('country')?.value;
        if (countryName) this.loadCitiesForCountry(countryName, false);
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
        cityControl?.enable();
      },
    });
  }

  private initializeForm(): void {
    const tournament = this.data.tournament;
    const source = tournament;

    const initialOrganizer: OrganizerOption | null =
      tournament?.organizer_id && tournament?.organizer
        ? {
            id: tournament.organizer_id,
            name: tournament.organizer.name,
            nickname: tournament.organizer.nickname ?? null,
            email: tournament.organizer.email ?? null,
            phone: tournament.organizer.phone ?? null,
          }
        : null;

    const numGroups = source?.number_of_groups ?? 1;
    const groupMode = numGroups > 1 ? 'group_wise' : 'open';
    const numberOfGroups = numGroups > 1 ? numGroups : 2;

    this.form = this.fb.group(
      {
        organizer: [initialOrganizer, [organizerRequiredValidator]],
        tournament_name: [source?.tournament_name ?? '', [Validators.required, Validators.maxLength(255)]],
        short_name: [source?.short_name ?? '', [Validators.maxLength(64)]],
        tournament_type: [normalizeEnumValue(source?.tournament_type, 'open_tournament'), [Validators.required]],
        venue_name: [source?.venue_name ?? 'TBD', [Validators.maxLength(255)]],
        start_date: [
          source?.start_date ? (parseCalendarDate(String(source.start_date)) ?? new Date()) : new Date(),
          [Validators.required],
        ],
        end_date: [
          source?.end_date ? (parseCalendarDate(String(source.end_date)) ?? new Date()) : new Date(),
          [Validators.required],
        ],
        number_of_teams: [source?.number_of_teams ?? 8, [Validators.required, Validators.min(1), Validators.max(500)]],
        group_mode: [groupMode, [Validators.required]],
        number_of_groups: [numberOfGroups, [Validators.min(2), Validators.max(16)]],
        country: [source?.country ?? '', [Validators.maxLength(100)]],
        city: [{ value: source?.city ?? '', disabled: !source?.country }, [Validators.required, Validators.maxLength(100)]],
        status: [normalizeEnumValue(tournament?.status_enum ?? tournament?.status, 'active'), [Validators.required]],
        prize: [source?.prize ?? '', [Validators.maxLength(255)]],
        display_image: [tournament?.display_image ? { files: [], existingUrls: [tournament.display_image] } : null],
        cover_image: [tournament?.cover_image ? { files: [], existingUrls: [tournament.cover_image] } : null],
      },
      { validators: [tournamentDateOrderValidator] }
    );
  }

  public endDateOrderShowError(): boolean {
    return !!(this.form.errors?.['dateOrder'] && (this.form.get('end_date')?.touched || this.form.get('start_date')?.touched));
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const v = this.form.getRawValue();
    const numGroups: number = v.group_mode === 'group_wise' ? Number(v.number_of_groups) || 2 : 1;
    const payload: TournamentUpdatePayload = {
      organizer_id: String((v.organizer as OrganizerOption)?.id ?? ''),
      tournament_name: v.tournament_name,
      short_name: String(v.short_name ?? '').trim() || null,
      tournament_type: v.tournament_type,
      venue_name: v.venue_name || 'TBD',
      start_date: formatCalendarDate(v.start_date) ?? '',
      end_date: formatCalendarDate(v.end_date) ?? '',
      number_of_teams: String(Number(v.number_of_teams)),
      number_of_groups: String(Math.max(1, Math.min(16, numGroups))),
      country: v.country ?? '',
      city: v.city,
      status: v.status,
      prize: String(v.prize ?? '').trim(),
    };
    const displayImageVal = v.display_image as FileUploadValue | null;
    const coverImageVal = v.cover_image as FileUploadValue | null;

    this.isSubmitting.set(true);

    const request$ =
      this.tournamentId == null
        ? this.tournamentsService.create(payload)
        : this.tournamentsService.update(this.tournamentId, payload);

    request$
      .pipe(
        switchMap((res) => {
          this.tournamentId = res.data.id;
          return forkJoin([
            this.mediaService.applyField(
              'tournament',
              res.data.id,
              'display_image',
              displayImageVal,
              this.originalHasDisplayImage
            ),
            this.mediaService.applyField('tournament', res.data.id, 'cover_image', coverImageVal, this.originalHasCoverImage),
          ]);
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
