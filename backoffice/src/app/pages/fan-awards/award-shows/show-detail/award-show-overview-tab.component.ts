import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { Observable, catchError, concat, finalize, last, of, switchMap, tap } from 'rxjs';

import { MISSING_VOTING_DATE, missingVotingDate, timeOf, toIsoDateTime } from '../award-datetime.function';
import { type CanLeave, confirmDiscard } from '../can-leave';
import { moveItem } from '../move-item.function';

import {
  AWARD_THEME_KEYS,
  type AwardSection,
  type AwardShowDetail,
  type AwardShowPayload,
  AwardShowService,
  type AwardTheme,
  type AwardThemeKey,
  toastAwardError,
} from 'src/app/services/award-show.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MediaService } from 'src/app/services/media.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { parseInstant } from 'src/app/shared/functions/date-contract';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import { AwardShowDetailStateService } from './award-show-detail-state.service';

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const THEME_LABELS: Record<AwardThemeKey, string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  background: 'Background',
  text: 'Text',
};

function newSectionId(type: string): string {
  return `${type.replace(/[^a-z0-9_-]/gi, '')}-${Math.random().toString(36).slice(2, 8)}`.slice(0, 40);
}

@Component({
  selector: 'app-award-show-overview-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    FormsModule,
    ReactiveFormsModule,
    TablerIconsModule,
    CommonSharedModule,
    FileUploadComponent,
    FormFieldComponent,
    DatePicker,
    InputText,
    Select,
    Textarea,
    ToggleSwitch,
  ],
  templateUrl: './award-show-overview-tab.component.html',
})
export class AwardShowOverviewTabComponent implements CanLeave {
  private readonly showService = inject(AwardShowService);
  private readonly mediaService = inject(MediaService);
  private readonly enumsService = inject(EnumsService);
  private readonly messageService = inject(MessageService);
  private readonly state = inject(AwardShowDetailStateService);
  private readonly fb = inject(FormBuilder);

  public readonly show = this.state.show;
  public readonly themeKeys = AWARD_THEME_KEYS;
  public readonly themeLabels = THEME_LABELS;
  public readonly sectionTypeOptions$ = this.enumsService.getOptions('award_section_type');

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public sections: AwardSection[] = [];
  public sectionsError: string | null = null;
  public newSectionType: string | null = null;

  /** Media fields that had a file when the form was built (a cleared one is deleted on save). */
  private originalMedia = { cover: false, stage_artwork: false };

  /** API: slug is editable only while draft; ceremony is frozen once results exist. */
  public readonly slugLocked = computed(() => this.show()?.status !== 'draft');
  public readonly ceremonyLocked = computed(() => {
    const status = this.show()?.status;
    return status === 'announced' || status === 'archived';
  });

  constructor() {
    this.buildForm(this.state.show());
    // Status can change from the shell action bar — keep lock rules in sync without wiping edits.
    effect(() => this.applyLocks(this.slugLocked(), this.ceremonyLocked()));
  }

  /** Route guard: switching tabs or leaving the show drops the form. Nothing to keep once the show is deleted. */
  public canLeave(): boolean | Observable<boolean> {
    if (!this.show() || !this.form.dirty) return true;
    return confirmDiscard(this.messageService, 'Discard Changes?', 'Your changes on the Overview have not been saved.');
  }

  @HostListener('window:beforeunload', ['$event'])
  public onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.form.dirty) event.preventDefault();
  }

  private buildForm(show: AwardShowDetail | null): void {
    const theme: AwardTheme = show?.theme ?? {};
    const themeGroup: Record<string, unknown> = {};
    for (const key of AWARD_THEME_KEYS) {
      themeGroup[key] = [theme[key] ?? '', [Validators.pattern(HEX_PATTERN)]];
    }

    this.form = this.fb.group({
      name: [show?.name ?? '', [Validators.required, Validators.maxLength(191)]],
      slug: [show?.slug ?? '', [Validators.maxLength(180), Validators.pattern(SLUG_PATTERN)]],
      description: [show?.description ?? '', [Validators.maxLength(5000)]],
      voting_opens_at_date: [parseInstant(show?.voting_opens_at)],
      voting_opens_at_time: [timeOf(show?.voting_opens_at)],
      voting_closes_at_date: [parseInstant(show?.voting_closes_at)],
      voting_closes_at_time: [timeOf(show?.voting_closes_at)],
      hub_priority: [show?.hub_priority ?? 0, [Validators.min(-1000), Validators.max(1000)]],
      ceremony_enabled: [show?.ceremony_enabled ?? false],
      theme: this.fb.group(themeGroup),
      cover: [show?.cover_url ? { files: [], existingUrls: [show.cover_url] } : null],
      stage_artwork: [show?.stage_artwork_url ? { files: [], existingUrls: [show.stage_artwork_url] } : null],
    });
    // Sections are only ever replaced immutably below, so the API array can be used as-is.
    this.sections = show?.sections ?? [];
    this.originalMedia = { cover: !!show?.cover_url, stage_artwork: !!show?.stage_artwork_url };
    this.applyLocks(this.slugLocked(), this.ceremonyLocked());
  }

  private applyLocks(slugLocked: boolean, ceremonyLocked: boolean): void {
    for (const [name, locked] of [
      ['slug', slugLocked],
      ['ceremony_enabled', ceremonyLocked],
    ] as const) {
      const control = this.form.get(name);
      if (locked) control?.disable({ emitEvent: false });
      else control?.enable({ emitEvent: false });
    }
  }

  // ── Theme ────────────────────────────────────────────────────────────────

  public themeValue(key: AwardThemeKey): string {
    const v = (this.form.get(['theme', key])?.value ?? '') as string;
    return HEX_PATTERN.test(v) ? v : '#000000';
  }

  public onThemePicked(key: AwardThemeKey, value: string): void {
    const control = this.form.get(['theme', key]);
    control?.setValue(value);
    control?.markAsDirty();
  }

  // ── Sections ─────────────────────────────────────────────────────────────

  public addSection(): void {
    const type = this.newSectionType;
    if (!type) return;
    const props = type === 'rich_text' ? { title: '', body: '' } : {};
    this.sections = [...this.sections, { id: newSectionId(type), type, props }];
    this.newSectionType = null;
    this.sectionsError = null;
    this.form.markAsDirty();
  }

  public removeSection(index: number): void {
    this.sections = this.sections.filter((_, i) => i !== index);
    this.sectionsError = null;
    this.form.markAsDirty();
  }

  public moveSection(index: number, delta: number): void {
    const next = moveItem(this.sections, index, delta);
    if (!next) return;
    this.sections = next;
    this.form.markAsDirty();
  }

  public patchSectionProp(index: number, key: 'title' | 'body', value: string): void {
    this.sections = this.sections.map((s, i) => (i === index ? { ...s, props: { ...s.props, [key]: value } } : s));
    this.sectionsError = null;
    this.form.markAsDirty();
  }

  public sectionLabel(type: string, options: { value: unknown; label: string }[] | null): string {
    return options?.find((o) => o.value === type)?.label ?? type;
  }

  private validateSections(): boolean {
    const missingBody = this.sections.findIndex((s) => s.type === 'rich_text' && !String(s.props?.body ?? '').trim());
    if (missingBody >= 0) {
      this.sectionsError = `Section ${missingBody + 1} (Rich Text) needs a body.`;
      return false;
    }
    this.sectionsError = null;
    return true;
  }

  // ── Save ─────────────────────────────────────────────────────────────────

  public onSubmit(): void {
    const show = this.show();
    if (!show) return;
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (!this.validateSections()) return;
    if (missingVotingDate(this.form.getRawValue())) {
      this.messageService.warning(MISSING_VOTING_DATE);
      return;
    }

    const payload = this.buildPayload(show);
    const raw = this.form.getRawValue();
    const media = (['cover', 'stage_artwork'] as const)
      .map((field) => ({ field, value: raw[field] as FileUploadValue | null, had: this.originalMedia[field] }))
      .filter(({ value, had }) => MediaService.fieldChanged(value, had));

    this.isSubmitting.set(true);
    this.showService
      .update(show.id, payload)
      .pipe(
        // The show is saved even if an image upload below fails — never leave the detail stale.
        tap((res) => this.state.set(res.data)),
        switchMap((res): Observable<{ data: AwardShowDetail }> => {
          if (media.length === 0) return of(res);
          return concat(
            ...media.map(({ field, value, had }) => this.mediaService.applyField('award-show', show.id, field, value, had))
          ).pipe(
            last(),
            switchMap(() => this.showService.getById(show.id)),
            catchError((err: unknown) => {
              toastAwardError(this.messageService, err);
              return of(res);
            })
          );
        }),
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: (res) => {
          this.state.set(res.data);
          this.submitted = false;
          this.buildForm(res.data);
        },
        error: (err: unknown) => {
          if (!applyServerValidationErrors(this.form, err)) toastAwardError(this.messageService, err);
        },
      });
  }

  private buildPayload(show: AwardShowDetail): AwardShowPayload {
    const v = this.form.getRawValue();
    const theme: AwardTheme = {};
    for (const key of AWARD_THEME_KEYS) {
      const hex = ((v.theme?.[key] as string | null) ?? '').trim();
      if (hex) theme[key] = hex;
    }
    const description = ((v.description as string | null) ?? '').trim();

    const payload: AwardShowPayload = {
      name: (v.name as string).trim(),
      description: description || null,
      voting_opens_at: toIsoDateTime(v.voting_opens_at_date, v.voting_opens_at_time),
      voting_closes_at: toIsoDateTime(v.voting_closes_at_date, v.voting_closes_at_time),
      hub_priority: Number(v.hub_priority ?? 0),
      theme: Object.keys(theme).length ? theme : null,
      sections: this.sections.map((s) => ({
        id: s.id,
        type: s.type,
        props: this.cleanProps(s),
      })),
    };
    if (!this.ceremonyLocked()) {
      payload.ceremony_enabled = !!v.ceremony_enabled;
    }
    const slug = ((v.slug as string | null) ?? '').trim();
    if (!this.slugLocked() && slug && slug !== show.slug) {
      payload.slug = slug;
    }
    return payload;
  }

  private cleanProps(section: AwardSection): AwardSection['props'] {
    const props: AwardSection['props'] = { ...section.props };
    if (section.type === 'rich_text') {
      const title = String(props.title ?? '').trim();
      props.title = title || null;
      props.body = String(props.body ?? '').trim();
    }
    return props;
  }
}
