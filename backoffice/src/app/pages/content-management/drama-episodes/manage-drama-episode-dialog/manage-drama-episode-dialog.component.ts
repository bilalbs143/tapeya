import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { of, throwError } from 'rxjs';
import { catchError, concatMap, finalize, switchMap } from 'rxjs/operators';

import type { DramaEpisode, DramaVideoSource } from 'src/app/services/drama-episode.service';
import { DramaEpisodeService } from 'src/app/services/drama-episode.service';
import type { DramaSerial } from 'src/app/services/drama-serial.service';
import { MediaService } from 'src/app/services/media.service';
import { SystemSettingService } from 'src/app/services/system-setting.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import {
  FileUploadComponent,
  type FileUploadValue,
  fileUploadRequired,
} from 'src/app/shared/components/file-upload/file-upload.component';
import { DRAMA_EPISODE_THUMBNAIL_UPLOAD_HINT } from 'src/app/shared/constants/thumbnail.constants';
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
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageDramaEpisodeDialogData {
  mode: 'create' | 'edit';
  episode?: DramaEpisode;
  serials: DramaSerial[];
}

const YOUTUBE_URL_PATTERN = /youtube\.com\/embed\/[a-zA-Z0-9_-]{11}/;

function youtubeUrlValidator(control: { value: string | null | undefined }) {
  const value = (control.value ?? '').trim();
  if (!value) return { required: true };
  return YOUTUBE_URL_PATTERN.test(value) ? null : { youtubeUrl: true };
}

@Component({
  selector: 'app-manage-drama-episode-dialog',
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
    Textarea,
  ],
  templateUrl: './manage-drama-episode-dialog.component.html',
})
export class ManageDramaEpisodeDialogComponent {
  public readonly data = injectDialogData<ManageDramaEpisodeDialogData>();
  private readonly episodeService = inject(DramaEpisodeService);
  private readonly mediaService = inject(MediaService);
  private readonly systemSettingService = inject(SystemSettingService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly thumbnailHint = DRAMA_EPISODE_THUMBNAIL_UPLOAD_HINT;
  public readonly midrollPolicy = signal<VodMidrollCuePolicy>(DEFAULT_VOD_MIDROLL_CUE_POLICY);
  public readonly midrollCuesHintText = signal(midrollCuesHint());
  public readonly midrollDefaultsHintText = signal(midrollDefaultsHint());
  public readonly midrollDurationHintText = signal(midrollDurationHint());
  public readonly uploadPercent = signal<number | null>(null);
  public readonly uploadLabel = signal('');
  private readonly originalHasThumbnail = !!this.data.episode?.thumbnail;
  private readonly originalHasVideo = this.data.episode?.video_source === 'upload' && !!this.data.episode?.video;

  public readonly serialOptions = computed(() => this.data.serials.map((s) => ({ value: s.id, label: s.title })));

  public readonly videoSourceOptions = [
    { value: 'youtube' as const, label: 'YouTube' },
    { value: 'upload' as const, label: 'Upload Video' },
  ];

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Episode' : 'Add Episode';
  }

  public get isEdit(): boolean {
    return this.data.mode === 'edit';
  }

  public get isYouTubeSource(): boolean {
    return this.form?.get('video_source')?.value === 'youtube';
  }

  public get isUploadSource(): boolean {
    return this.form?.get('video_source')?.value === 'upload';
  }

  public get youtubeUrlErrorOverride(): string | null {
    const control = this.form.get('video_url');
    if (!control?.hasError('youtubeUrl')) {
      return null;
    }
    return 'Enter a YouTube embed URL';
  }

  public readonly cueError = signal<string | null>(null);

  constructor() {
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

    const e = this.data.episode;
    const videoSource: DramaVideoSource = e?.video_source ?? 'youtube';
    const midrollDisabled = Array.isArray(e?.ad_midroll_cues_sec) && e.ad_midroll_cues_sec.length === 0;
    this.form = this.fb.group({
      drama_serial_id: [e?.drama_serial_id ?? '', [Validators.required]],
      episode_number: [e?.episode_number ?? 1, [Validators.required, Validators.min(1)]],
      title: [e?.title ?? '', [Validators.required, Validators.maxLength(255)]],
      description: [e?.description ?? '', [Validators.maxLength(5000)]],
      video_source: [videoSource, [Validators.required]],
      video_url: [videoSource === 'youtube' ? (e?.video ?? '') : ''],
      duration_seconds: [e?.duration_seconds ?? null],
      midroll_disabled: [midrollDisabled],
      ad_midroll_cues_sec: [midrollDisabled ? '' : formatCueList(e?.ad_midroll_cues_sec)],
      is_active: [e?.is_active ?? true],
      thumbnail: [e?.thumbnail ? { files: [], existingUrls: [e.thumbnail] } : null],
      video: [videoSource === 'upload' && e?.video ? { files: [], existingUrls: [e.video] } : null],
    });
    this.applyVideoSourceValidators(videoSource);
    this.form.get('video_source')!.valueChanges.subscribe((source: DramaVideoSource) => {
      this.applyVideoSourceValidators(source);
    });
  }

  private applyVideoSourceValidators(source: DramaVideoSource): void {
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
    const videoSource = raw.video_source as DramaVideoSource;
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
      drama_serial_id: Number(raw.drama_serial_id),
      episode_number: Number(raw.episode_number),
      title: raw.title.trim(),
      description: raw.description?.trim() || null,
      video_source: videoSource,
      ...(videoSource === 'youtube' ? { video: raw.video_url?.trim() || null } : {}),
      duration_seconds: durationSeconds,
      ad_midroll_cues_sec: cuesResult.cues,
      is_active: raw.is_active ?? true,
    };

    this.isSubmitting.set(true);
    this.uploadPercent.set(null);
    this.uploadLabel.set('');
    const request$ =
      this.data.mode === 'create'
        ? this.episodeService.create(payload)
        : this.episodeService.update(this.data.episode!.id, payload);

    request$
      .pipe(
        switchMap((res) => {
          const id = res.data.id;
          const hasNewThumbnail = (thumbnailVal?.files?.length ?? 0) > 0;
          const hasNewVideo = videoSource === 'upload' && (videoVal?.files?.length ?? 0) > 0;

          const thumb$ = this.mediaService.applyField(
            'drama-episode',
            id,
            'thumbnail',
            thumbnailVal,
            this.originalHasThumbnail,
            hasNewThumbnail
              ? (percent) => {
                  this.uploadLabel.set('Uploading thumbnail…');
                  this.uploadPercent.set(percent);
                }
              : undefined
          );

          const video$ =
            videoSource === 'upload'
              ? this.mediaService.applyField(
                  'drama-episode',
                  id,
                  'video',
                  videoVal,
                  this.originalHasVideo,
                  hasNewVideo
                    ? (percent) => {
                        this.uploadLabel.set('Uploading video…');
                        this.uploadPercent.set(percent);
                      }
                    : undefined
                )
              : of(undefined);

          return thumb$.pipe(
            concatMap(() => video$),
            catchError((err) => {
              if (this.data.mode !== 'create') {
                return throwError(() => err);
              }
              return this.episodeService.delete(id, { silent: true }).pipe(
                catchError(() => of(undefined)),
                switchMap(() => throwError(() => err))
              );
            })
          );
        }),
        finalize(() => {
          this.isSubmitting.set(false);
          this.uploadPercent.set(null);
          this.uploadLabel.set('');
        })
      )
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => undefined,
      });
  }
}
