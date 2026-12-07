import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { AutoComplete, type AutoCompleteCompleteEvent, type AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { of, Subscription } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';

import { Country, LocationService } from 'src/app/services/location.service';
import { MediaService } from 'src/app/services/media.service';
import { MessageService } from 'src/app/services/message.service';
import { type TeamRow, type TeamSavePayload, type TeamUserCandidate, TeamsService } from 'src/app/services/teams.service';
import { UsersService } from 'src/app/services/users.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { TEAM_LOGO_ASPECT } from 'src/app/shared/constants/thumbnail.constants';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageTeamDialogData {
  mode: 'create' | 'edit';
  team?: TeamRow;
}

@Component({
  selector: 'app-manage-team-dialog',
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
  templateUrl: './manage-team-dialog.component.html',
})
export class ManageTeamDialogComponent implements OnInit, OnDestroy {
  public readonly data = injectDialogData<ManageTeamDialogData>();
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);
  private readonly teamsService = inject(TeamsService);
  private readonly mediaService = inject(MediaService);
  private readonly usersService = inject(UsersService);
  private readonly locationService = inject(LocationService);
  private readonly messageService = inject(MessageService);
  private readonly sub = new Subscription();

  private readonly originalHasLogo = !!this.data.team?.logo;
  private teamId: number | null = this.data.team?.id ?? null;

  public form!: FormGroup;
  public readonly ownerSearch = this.fb.nonNullable.control('');

  public countriesList: Country[] = [];
  public cities: { id: number; name: string }[] = [];
  public owner: TeamUserCandidate | null = null;
  public ownerCandidates: TeamUserCandidate[] = [];

  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly logoAspect = TEAM_LOGO_ASPECT;

  public get title(): string {
    return this.data.mode === 'create' ? 'Create Team' : `Edit Team — ${this.data.team?.name ?? ''}`;
  }

  public get submitButtonText(): string {
    return this.data.mode === 'create' ? 'Create' : 'Save';
  }

  public ngOnInit(): void {
    this.initializeForm();
    this.sub.add(
      this.form.get('country')!.valueChanges.subscribe((countryName) => {
        this.form.patchValue({ city: '' }, { emitEvent: false });
        this.fillCitiesForCountry(countryName);
      })
    );

    this.locationService.getCountries().subscribe({
      next: (res) => {
        this.countriesList = res.data ?? [];
        if (this.data.mode === 'edit' && this.data.team) {
          this.applyTeamToForm(this.data.team);
          this.teamsService.getById(this.data.team.id).subscribe({
            next: (r) => {
              if (r.data) {
                this.applyTeamToForm(r.data);
              }
            },
            error: () => undefined,
          });
        }
      },
      error: () => {
        this.countriesList = [];
      },
    });
  }

  private initializeForm(): void {
    this.form = this.fb.group({
      name: ['', [Validators.required, Validators.maxLength(255)]],
      code: ['', [Validators.required, Validators.maxLength(20)]],
      country: ['', [Validators.required, Validators.maxLength(100)]],
      city: [{ value: '', disabled: true }, [Validators.required, Validators.maxLength(100)]],
      sponsor: ['', [Validators.maxLength(500)]],
      icon_players: ['', [Validators.maxLength(500)]],
      owner_user_id: [0, [Validators.required, Validators.min(1)]],
      logo: [null as FileUploadValue | null],
    });
  }

  private fillCitiesForCountry(countryName: string | null): void {
    const cityControl = this.form.get('city');

    if (!countryName) {
      this.cities = [];
      cityControl?.setValue('');
      cityControl?.disable();
      return;
    }

    const country = this.countriesList.find((c) => c.name === countryName);
    const code = country?.country_code;
    if (!code) {
      this.cities = [];
      cityControl?.setValue('');
      cityControl?.disable();
      return;
    }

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

  private applyTeamToForm(t: TeamRow): void {
    this.form.patchValue(
      {
        name: t.name,
        code: t.code,
        country: t.country ?? '',
        city: t.city ?? '',
        sponsor: t.sponsor ?? '',
        icon_players: t.icon_players ?? '',
        owner_user_id: t.owner_id,
      },
      { emitEvent: false }
    );
    this.owner = t.owner ?? null;
    this.ownerSearch.setValue('', { emitEvent: false });
    if (t.logo) {
      this.form.patchValue({ logo: { files: [], existingUrls: [t.logo] } as FileUploadValue }, { emitEvent: false });
    }
    this.fillCitiesForCountry(t.country || null);
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public userChipLabel(u: TeamUserCandidate): string {
    const nick = u.nickname?.trim();
    if (nick) {
      return nick;
    }
    return u.name?.trim() || `#${u.id}`;
  }

  public userOptionLabel(c: TeamUserCandidate): string {
    const tail = c.email || c.phone || c.nickname || `#${c.id}`;
    return `${c.name} — ${tail}`;
  }

  public onOwnerSearchComplete(event: AutoCompleteCompleteEvent): void {
    this.usersService
      .adminUserSearch(event.query ?? '')
      .pipe(catchError(() => of({ data: [] as TeamUserCandidate[] })))
      .subscribe((res) => {
        this.ownerCandidates = res.data ?? [];
      });
  }

  public onOwnerSelected(event: AutoCompleteSelectEvent): void {
    const user = event.value as TeamUserCandidate;
    if (!user?.id) {
      return;
    }
    this.owner = user;
    this.form.patchValue({ owner_user_id: user.id });
    this.ownerSearch.setValue('', { emitEvent: false });
    this.ownerCandidates = [];
  }

  public removeOwner(): void {
    this.owner = null;
    this.form.patchValue({ owner_user_id: 0 });
    this.ownerSearch.setValue('', { emitEvent: false });
    this.ownerCandidates = [];
  }

  public ownerSearchPlaceholder(): string {
    return this.owner ? 'Search to replace…' : 'Search to assign…';
  }

  private buildPayload(): TeamSavePayload {
    const v = this.form.getRawValue();
    const sponsor = String(v.sponsor ?? '').trim();
    const iconPlayers = String(v.icon_players ?? '').trim();
    return {
      name: String(v.name).trim(),
      code: String(v.code).trim(),
      country: String(v.country).trim(),
      city: String(v.city).trim(),
      sponsor: sponsor || null,
      icon_players: iconPlayers || null,
      owner_user_id: Number(v.owner_user_id),
    };
  }

  public onSubmit(): void {
    this.submitted = true;
    this.form.markAllAsTouched();
    if (!this.form.valid || !this.form.value.owner_user_id) {
      this.messageService.error('Fill all required fields and choose a team owner (app user).');
      return;
    }
    const payload = this.buildPayload();
    const logoVal = this.form.getRawValue().logo as FileUploadValue | null;

    this.isSubmitting.set(true);
    let savedTeam: TeamRow | null = null;
    const request$ = this.teamId == null ? this.teamsService.create(payload) : this.teamsService.update(this.teamId, payload);

    request$
      .pipe(
        switchMap((res) => {
          this.teamId = res.data.id;
          savedTeam = res.data ?? null;
          return this.mediaService.applyField('team', res.data.id, 'logo', logoVal, this.originalHasLogo);
        }),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: () => {
          this.messageService.success(this.data.mode === 'create' ? 'Team created.' : 'Team updated.');
          this.dialogRef.close(savedTeam);
        },
        error: (err: unknown) => {
          applyServerValidationErrors(this.form, err);
        },
      });
  }
}
