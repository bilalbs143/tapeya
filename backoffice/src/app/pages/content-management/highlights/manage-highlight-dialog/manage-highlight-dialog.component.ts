import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { RadioButton } from 'primeng/radiobutton';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { forkJoin } from 'rxjs';
import { finalize, switchMap } from 'rxjs/operators';

import type { Highlight, HighlightVideoSource } from 'src/app/services/highlight.service';
import { HighlightService } from 'src/app/services/highlight.service';
import { MediaService } from 'src/app/services/media.service';
import { SystemSettingService } from 'src/app/services/system-setting.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import {
  FileUploadComponent,
  type FileUploadValue,
  fileUploadRequired,
} from 'src/app/shared/components/file-upload/file-upload.component';
import { HIGHLIGHT_THUMBNAIL_UPLOAD_HINT } from 'src/app/shared/constants/thumbnail.constants';
import {
  DEFAULT_VOD_MIDROLL_CUE_POLICY,
  formatCueList,
  midrollCuesHint,
  midrollDefaultsHint,
  midrollDurationHint,
  parseCueList,
  parseOptionalPositiveInt,
  type VodMidrollCuePolicy,
  vodMidrollPolicyFromSettings,
} from 'src/app/shared/functions/vod-midroll-cues.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageHighlightDialogData {
  mode: 'create' | 'edit';
  highlight?: Highlight;
}

const YOUTUBE_URL_PATTERN = /youtube\.com\/embed\/[a-zA-Z0-9_-]{11}/;

function youtubeUrlValidator(control: { value: string | null | undefined }) {
  const value = (control.value ?? '').trim();
  if (!value) {
    return { required: true };
  }
  return YOUTUBE_URL_PATTERN.test(value) ? null : { youtubeUrl: true };
}

@Component({
  selector: 'app-manage-highlight-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    CommonSharedModule,
    FileUploadComponent,
    FormFieldComponent,
    InputText,
    Textarea,
    RadioButton,
    ToggleSwitch,
  ],
  templateUrl: './manage-highlight-dialog.component.html',
})
export class ManageHighlightDialogComponent {
  public readonly data = injectDialogData<ManageHighlightDialogData>();
  private readonly highlightService = inject(HighlightService);
  private readonly mediaService = inject(MediaService);
  private readonly systemSettingService = inject(SystemSettingService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly thumbnailHint = HIGHLIGHT_THUMBNAIL_UPLOAD_HINT;
  public readonly midrollPolicy = signal<VodMidrollCuePolicy>(DEFAULT_VOD_MIDROLL_CUE_POLICY);
  public readonly midrollCuesHintText = signal(midrollCuesHint());
  public readonly midrollDefaultsHintText = signal(midrollDefaultsHint());
  public readonly midrollDurationHintText = signal(midrollDurationHint());

  private readonly originalHasThumbnail = !!this.data.highlight?.thumbnail;
  private readonly originalHasVideo = this.data.highlight?.video_source === 'upload' && !!this.data.highlight?.video;
  private highlightId: number | null = this.data.highlight?.id ?? null;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Highlight' : 'Add Highlight';
  }

  public get isEdit(): boolean {
    return this.highlightId != null;
  }

  public get isYouTubeSource(): boolean {
    return this.form?.get('video_source')?.value === 'youtube';
  }

  public get isUploadSource(): boolean {
    return this.form?.get('video_source')?.value === 'upload';
  }

  constructor() {
    this.initializeForm();
    this.systemSettingService.getAll().subscribe({
      next: (res) => {
        const policy = vodMidrollPolicyFromSettings(res.data ?? []);
        this.midrollPolicy.set(policy);
        this.midrollCuesHintText.set(midrollCuesHint(policy));
        this.midrollDefaultsHintText.set(midrollDefaultsHint(policy));
        this.midrollDurationHintText.set(midrollDurationHint(policy));
      },
      error: () => {
        /* keep seeded defaults */
      },
    });
  }

  public readonly cueError = signal<string | null>(null);

  private initializeForm(): void {
    const h = this.data.highlight;
    const videoSource: HighlightVideoSource = h?.video_source ?? 'youtube';
    const midrollDisabled = Array.isArray(h?.ad_midroll_cues_sec) && h.ad_midroll_cues_sec.length === 0;

    this.form = this.fb.group({
      title: [h?.title ?? '', [Validators.required, Validators.maxLength(255)]],
      description: [h?.description ?? '', [Validators.maxLength(5000)]],
      video_source: [videoSource, [Validators.required]],
      video_url: [videoSource === 'youtube' ? (h?.video ?? '') : ''],
      duration: [h?.duration ?? '', [Validators.maxLength(32)]],
      duration_seconds: [h?.duration_seconds ?? null],
      midroll_disabled: [midrollDisabled],
      ad_midroll_cues_sec: [midrollDisabled ? '' : formatCueList(h?.ad_midroll_cues_sec)],
      is_active: [h?.is_active ?? true],
      thumbnail: [h?.thumbnail ? { files: [], existingUrls: [h.thumbnail] } : null],
      video: [videoSource === 'upload' && h?.video ? { files: [], existingUrls: [h.video] } : null],
    });

    this.applyVideoSourceValidators(videoSource);
    this.form.get('video_source')!.valueChanges.subscribe((source: HighlightVideoSource) => {
      this.applyVideoSourceValidators(source);
    });
  }

  private applyVideoSourceValidators(source: HighlightVideoSource): void {
    const videoUrl = this.form.get('video_url')!;
    const video = this.form.get('video')!;

    if (source === 'youtube') {
      videoUrl.setValidators([youtubeUrlValidator, Validators.maxLength(2048)]);
      video.clearValidators();
      video.setValue(null);
    } else {
      videoUrl.clearValidators();
      videoUrl.setValue('');
      const videoValue = video.value as FileUploadValue | null;
      const hasExisting = (videoValue?.existingUrls?.length ?? 0) > 0;
      const needsUpload = !hasExisting && !(this.isEdit && this.originalHasVideo);
      video.setValidators(needsUpload ? [fileUploadRequired] : []);
    }

    videoUrl.updateValueAndValidity();
    video.updateValueAndValidity();
  }

  public youtubeUrlError(): string | null {
    const control = this.form.get('video_url');
    if (!control?.invalid || (!control.touched && !this.submitted)) {
      return null;
    }
    if (control.hasError('required')) {
      return 'YouTube embed URL is required';
    }
    if (control.hasError('youtubeUrl')) {
      return 'Enter a YouTube embed URL (e.g. https://www.youtube.com/embed/VIDEO_ID)';
    }
    if (control.hasError('maxlength')) {
      return 'URL is too long';
    }
    return null;
  }

  public onSubmit(): void {
    this.submitted = true;
    this.cueError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const thumbnailVal = raw.thumbnail as FileUploadValue | null;
    const videoVal = raw.video as FileUploadValue | null;
    const videoSource = raw.video_source as HighlightVideoSource;
    const durationSeconds = parseOptionalPositiveInt(raw.duration_seconds);
    const cuesResult = parseCueList(raw.ad_midroll_cues_sec, {
      midrollDisabled: Boolean(raw.midroll_disabled),
      durationSeconds,
      policy: this.midrollPolicy(),
    });
    if (!cuesResult.ok) {
      this.cueError.set(cuesResult.error);
      return;
    }

    const payload = {
      title: raw.title.trim(),
      description: raw.description?.trim() || null,
      video_source: videoSource,
      ...(videoSource === 'youtube' ? { video: raw.video_url?.trim() || null } : {}),
      duration: raw.duration?.trim() || null,
      duration_seconds: durationSeconds,
      ad_midroll_cues_sec: cuesResult.cues,
      is_active: raw.is_active ?? true,
    };

    this.isSubmitting.set(true);

    const request$ =
      this.highlightId == null ? this.highlightService.create(payload) : this.highlightService.update(this.highlightId, payload);

    request$
      .pipe(
        switchMap((res) => {
          this.highlightId = res.data.id;
          const id = res.data.id;
          const mediaTasks = [
            this.mediaService.applyField('highlight', id, 'thumbnail', thumbnailVal, this.originalHasThumbnail),
          ];

          if (videoSource === 'upload') {
            mediaTasks.push(this.mediaService.applyField('highlight', id, 'video', videoVal, this.originalHasVideo));
          }

          return forkJoin(mediaTasks);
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
