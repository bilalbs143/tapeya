import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePicker } from 'primeng/datepicker';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { finalize } from 'rxjs/operators';

import type {
  AdCampaign,
  AdCampaignSavePayload,
  AdCampaignStatus,
  AdCampaignSurface,
  AdProductFamily,
} from 'src/app/services/ad/ad-campaign.service';
import { AdCampaignService } from 'src/app/services/ad/ad-campaign.service';
import type { BrandPartner } from 'src/app/services/ad/brand-partner.service';
import { BrandPartnerService } from 'src/app/services/ad/brand-partner.service';
import { type Country, LocationService } from 'src/app/services/location.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { formatInstant, parseInstant } from 'src/app/shared/functions/date-contract';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageAdCampaignDialogData {
  mode: 'create' | 'edit';
  campaign?: AdCampaign;
}

const STATUS_OPTIONS: { value: AdCampaignStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'ended', label: 'Ended' },
];

const FAMILY_OPTIONS: { value: AdProductFamily; label: string }[] = [
  { value: 'in_feed', label: 'In-Feed' },
  { value: 'watch', label: 'Watch: Live, Highlights, Entertainment' },
];

const IN_FEED_SURFACES: { value: AdCampaignSurface; label: string }[] = [
  { value: 'home_feed', label: 'Home Feed' },
  { value: 'reels_feed', label: 'Reels Feed' },
];

const WATCH_SURFACES: { value: AdCampaignSurface; label: string }[] = [
  { value: 'live_overlay', label: 'Live — Overlay' },
  { value: 'live_break', label: 'Live — Break' },
  { value: 'highlight_preroll', label: 'Highlights — Pre-roll' },
  { value: 'highlight_overlay', label: 'Highlights — Overlay' },
  { value: 'highlight_midroll', label: 'Highlights — Mid-roll' },
  { value: 'entertainment_preroll', label: 'Entertainment — Pre-roll' },
  { value: 'entertainment_overlay', label: 'Entertainment — Overlay' },
  { value: 'entertainment_midroll', label: 'Entertainment — Mid-roll' },
];

const PLATFORM_OPTIONS: { value: string; label: string }[] = [
  { value: 'ios', label: 'iOS' },
  { value: 'android', label: 'Android' },
  { value: 'web', label: 'Web' },
];

@Component({
  selector: 'app-manage-ad-campaign-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    CommonSharedModule,
    FormFieldComponent,
    InputText,
    InputNumber,
    Select,
    MultiSelect,
    DatePicker,
    Textarea,
  ],
  templateUrl: './manage-ad-campaign-dialog.component.html',
})
export class ManageAdCampaignDialogComponent implements OnInit {
  public readonly data = injectDialogData<ManageAdCampaignDialogData>();
  private readonly campaignService = inject(AdCampaignService);
  private readonly brandPartnerService = inject(BrandPartnerService);
  private readonly locationService = inject(LocationService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public brandPartnerOptions: { label: string; value: number }[] = [];
  public countriesList: Country[] = [];
  public readonly statusOptions = STATUS_OPTIONS;
  public readonly familyOptions = FAMILY_OPTIONS;
  public readonly platformOptions = PLATFORM_OPTIONS;

  private readonly productFamily = signal<AdProductFamily>(this.data.campaign?.product_family ?? 'in_feed');

  public readonly surfaceOptions = computed(() => (this.productFamily() === 'watch' ? WATCH_SURFACES : IN_FEED_SURFACES));

  public readonly isInFeedFamily = computed(() => this.productFamily() === 'in_feed');

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Campaign' : 'Add Campaign';
  }

  public ngOnInit(): void {
    this.initializeForm();
    this.loadBrandPartners();
    this.loadCountries();
  }

  private initializeForm(): void {
    const c = this.data.campaign;
    const targeting = c?.targeting_json ?? {};
    const countries = (targeting.countries ?? []).map((code) => String(code).trim().toUpperCase()).filter(Boolean);
    const platforms = (targeting.platforms ?? []).map((p) => String(p).trim().toLowerCase()).filter(Boolean);
    const family: AdProductFamily = c?.product_family ?? 'in_feed';
    const defaultSurfaces: AdCampaignSurface[] = family === 'watch' ? ['live_overlay'] : ['home_feed'];
    this.form = this.fb.group({
      brand_partner_id: [c?.brand_partner_id ?? null, [Validators.required]],
      name: [c?.name ?? '', [Validators.required, Validators.maxLength(255)]],
      status: [c?.status ?? 'draft', [Validators.required]],
      product_family: [family, [Validators.required]],
      starts_at_date: [this.parseDateTimeToDate(c?.starts_at)],
      starts_at_time: [this.parseDateTimeToTime(c?.starts_at)],
      ends_at_date: [this.parseDateTimeToDate(c?.ends_at)],
      ends_at_time: [this.parseDateTimeToTime(c?.ends_at)],
      priority: [c?.priority ?? 0, [Validators.min(0)]],
      surfaces: [c?.surfaces?.length ? [...c.surfaces] : defaultSurfaces, [Validators.required, Validators.minLength(1)]],
      slot_every_n: [c?.slot_every_n ?? 8, [Validators.min(3)]],
      platforms: [platforms],
      countries: [countries],
      budget_notes: [c?.budget_notes ?? ''],
    });

    this.productFamily.set(family);
    this.form
      .get('product_family')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((next: AdProductFamily) => {
        this.onFamilyChange(next);
        this.productFamily.set(next);
      });
  }

  private onFamilyChange(family: AdProductFamily): void {
    const allowed = new Set((family === 'watch' ? WATCH_SURFACES : IN_FEED_SURFACES).map((s) => s.value));
    const current = (this.form.get('surfaces')?.value ?? []) as AdCampaignSurface[];
    const kept = current.filter((s) => allowed.has(s));
    if (kept.length === 0) {
      this.form.patchValue({
        surfaces: family === 'watch' ? (['live_overlay'] as AdCampaignSurface[]) : (['home_feed'] as AdCampaignSurface[]),
      });
    } else if (kept.length !== current.length) {
      this.form.patchValue({ surfaces: kept });
    }
  }

  private loadBrandPartners(): void {
    this.brandPartnerService.getList({ per_page: 100, page: 1, 'filter[status]': 'active' }).subscribe({
      next: (res) => {
        const active = res.data ?? [];
        const currentId = this.data.campaign?.brand_partner_id;
        const current = this.data.campaign?.brand_partner;
        let partners = active;
        if (currentId && current && !active.some((p) => p.id === currentId)) {
          partners = [{ ...current, id: currentId } as BrandPartner, ...active];
        }
        this.brandPartnerOptions = partners.map((p) => ({ label: p.name, value: p.id }));
      },
      error: () => (this.brandPartnerOptions = []),
    });
  }

  private loadCountries(): void {
    this.locationService.getCountries().subscribe({
      next: (res) => (this.countriesList = res.data ?? []),
      error: () => (this.countriesList = []),
    });
  }

  private parseDateTimeToDate(value: string | null | undefined): Date | null {
    return parseInstant(value);
  }

  private parseDateTimeToTime(value: string | null | undefined): string {
    if (!value) return '';
    const d = parseInstant(value);
    if (!d) return '';
    const h = d.getHours().toString().padStart(2, '0');
    const m = d.getMinutes().toString().padStart(2, '0');
    return `${h}:${m}`;
  }

  private toIsoDateTime(date: Date | null, time: string | null): string | null {
    if (!date) return null;
    const [h = '0', m = '0'] = (time || '00:00').split(':');
    const d = new Date(date);
    d.setHours(parseInt(h, 10), parseInt(m, 10), 0, 0);
    return formatInstant(d);
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const family = raw.product_family as AdProductFamily;
    const countries = ((raw.countries as string[]) ?? []).map((code) => String(code).trim().toUpperCase()).filter(Boolean);
    const platforms = ((raw.platforms as string[]) ?? []).map((p) => String(p).trim().toLowerCase()).filter(Boolean);
    const payload: AdCampaignSavePayload = {
      brand_partner_id: Number(raw.brand_partner_id),
      name: String(raw.name).trim(),
      status: raw.status as AdCampaignStatus,
      product_family: family,
      starts_at: this.toIsoDateTime(raw.starts_at_date, raw.starts_at_time),
      ends_at: this.toIsoDateTime(raw.ends_at_date, raw.ends_at_time),
      priority: Number(raw.priority ?? 0),
      surfaces: (raw.surfaces ?? []) as AdCampaignSurface[],
      // Density fields only matter for In-Feed; keep DB defaults for Watch.
      slot_every_n:
        family === 'in_feed' && raw.slot_every_n != null && String(raw.slot_every_n).trim() !== '' ? Number(raw.slot_every_n) : 8,
      max_ads_per_response: 1,
      targeting_json: {
        platforms,
        countries,
      },
      budget_notes: (raw.budget_notes ?? '').trim() || null,
    };

    this.isSubmitting.set(true);
    const request$ =
      this.data.mode === 'create'
        ? this.campaignService.create(payload)
        : this.campaignService.update(this.data.campaign!.id, payload);

    request$.pipe(finalize(() => this.isSubmitting.set(false))).subscribe({
      next: () => this.dialogRef.close(true),
      error: () => {
        /* interceptor toast */
      },
    });
  }
}
