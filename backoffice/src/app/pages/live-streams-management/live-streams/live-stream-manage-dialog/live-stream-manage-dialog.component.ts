import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { finalize, map, switchMap } from 'rxjs/operators';

import { CreateYoutubeStreamKeyDialogComponent } from 'src/app/pages/live-streams-management/youtube-stream-keys/create-youtube-stream-key-dialog/create-youtube-stream-key-dialog.component';
import { liveStreamStatusLabel } from 'src/app/pages/tournaments-management/match-controller/live-stream.utils';
import {
  LiveStreamService,
  type LiveStreamListItem,
  type LiveStreamPayload,
  type LiveStreamStatus,
  type YoutubeStreamKey,
} from 'src/app/services/live-stream.service';
import { MediaService } from 'src/app/services/media.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent, type FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { LIVE_STREAM_THUMBNAIL_UPLOAD_HINT } from 'src/app/shared/constants/thumbnail.constants';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface LiveStreamManageDialogData {
  stream: LiveStreamListItem;
}

type StreamAction = 'save' | 'start' | 'end' | 'delete' | 'sync' | 'setup';
type CopyField = 'rtmp' | 'key' | 'backup';

const PROVIDER_LABELS: Record<string, string> = {
  external: 'External URL',
  youtube: 'YouTube RTMP',
};

@Component({
  selector: 'app-live-stream-manage-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    TablerIconsModule,
    Button,
    InputText,
    Select,
    CommonSharedModule,
    FileUploadComponent,
    FormFieldComponent,
    Textarea,
  ],
  templateUrl: './live-stream-manage-dialog.component.html',
})
export class LiveStreamManageDialogComponent implements OnInit {
  public readonly data = injectDialogData<LiveStreamManageDialogData>();
  public readonly dialogRef = injectDialogRef();
  private readonly streamApi = inject(LiveStreamService);
  private readonly mediaService = inject(MediaService);
  private readonly messageService = inject(MessageService);
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public payload: LiveStreamPayload | null = null;
  public readonly loading = signal(true);
  public readonly activeAction = signal<StreamAction | null>(null);
  public copiedField: CopyField | null = null;
  public mutated = false;
  public submitted = false;
  public readonly streamThumbnailHint = LIVE_STREAM_THUMBNAIL_UPLOAD_HINT;
  public availableKeys: YoutubeStreamKey[] = [];
  public readonly loadingKeys = signal(false);
  private originalHasThumbnail = false;

  public ngOnInit(): void {
    this.form = this.fb.group({
      title: ['', [Validators.required, Validators.maxLength(100)]],
      description: ['', Validators.maxLength(500)],
      streaming_url: ['', Validators.maxLength(2048)],
      youtube_stream_key_id: [null as number | null],
      thumbnail: [null as FileUploadValue | null],
    });

    this.loadStream();
  }

  public loadAvailableKeys(): void {
    this.loadingKeys.set(true);
    this.streamApi.listYoutubeStreamKeys().subscribe({
      next: (keys) => {
        const currentId = this.form?.get('youtube_stream_key_id')?.value as number | null;
        this.availableKeys = keys.filter((key) => key.is_active && (!key.in_use || key.id === currentId));
        this.loadingKeys.set(false);
      },
      error: () => {
        this.loadingKeys.set(false);
      },
    });
  }

  public openCreateKeyDialog(): void {
    this.messageService.openDialog<CreateYoutubeStreamKeyDialogComponent, boolean>(
      CreateYoutubeStreamKeyDialogComponent,
      {},
      (saved) => saved && this.loadAvailableKeys(),
      { widthSize: 'sm', disableClose: true }
    );
  }

  public get stream() {
    return this.payload?.stream ?? null;
  }

  public get ingest() {
    return this.payload?.ingest ?? null;
  }

  public get status(): LiveStreamStatus {
    return this.stream?.status ?? this.data.stream.status;
  }

  public get isExternal(): boolean {
    return this.stream?.provider === 'external';
  }

  public get isYoutube(): boolean {
    return this.stream?.provider === 'youtube';
  }

  public get isLive(): boolean {
    return this.status === 'live';
  }

  public get providerLabel(): string {
    const provider = this.stream?.provider ?? this.data.stream.provider;
    return PROVIDER_LABELS[provider] ?? provider;
  }

  public get copyFields(): { field: CopyField; label: string; value: string }[] {
    const ingest = this.ingest;
    if (!ingest) {
      return [];
    }

    const fields: { field: CopyField; label: string; value: string }[] = [
      { field: 'rtmp', label: 'RTMP URL', value: ingest.rtmp_url },
      { field: 'key', label: 'Stream Key', value: ingest.stream_key },
    ];

    if (ingest.backup_rtmp_url) {
      fields.push({ field: 'backup', label: 'Backup RTMP URL', value: ingest.backup_rtmp_url });
    }

    return fields;
  }

  public statusLabel(): string {
    return liveStreamStatusLabel(this.status);
  }

  public loadStream(): void {
    this.loading.set(true);
    this.streamApi.getStreamById(this.data.stream.id).subscribe({
      next: (payload) => {
        this.payload = payload;
        this.patchForm(payload);
        this.applyProviderValidators();
        this.loading.set(false);
        this.loadAvailableKeys();
      },
      error: () => {
        this.loading.set(false);
        this.messageService.error('Failed to load live stream.');
      },
    });
  }

  public save(): void {
    this.submitted = true;
    if (this.form.invalid || this.activeAction()) {
      this.form.markAllAsTouched();
      return;
    }

    this.activeAction.set('save');
    const value = this.form.getRawValue();
    const thumbnailVal = value.thumbnail as FileUploadValue | null;

    this.streamApi
      .updateStream(this.data.stream.id, {
        title: value.title.trim(),
        description: value.description?.trim() || null,
        streaming_url: this.isExternal ? value.streaming_url.trim() : value.streaming_url?.trim() || null,
      })
      .pipe(
        switchMap((row) =>
          this.mediaService
            .applyField('live-stream', this.data.stream.id, 'thumbnail', thumbnailVal, this.originalHasThumbnail)
            .pipe(map(() => row))
        ),
        finalize(() => this.activeAction.set(null))
      )
      .subscribe({
        next: (row) => {
          if (this.payload?.stream) {
            this.payload.stream = { ...this.payload.stream, ...row };
          }
          const hasNewFile = (thumbnailVal?.files?.length ?? 0) > 0;
          const hasExisting = (thumbnailVal?.existingUrls?.length ?? 0) > 0;
          this.originalHasThumbnail = hasNewFile || hasExisting;
          this.markMutated();
          this.messageService.success('Stream updated.');
        },
        error: () => this.messageService.error('Failed to update live stream. Please try again.'),
      });
  }

  public goLive(): void {
    this.activeAction.set('start');
    this.streamApi
      .startStream(this.data.stream.id)
      .pipe(finalize(() => this.activeAction.set(null)))
      .subscribe({
        next: ({ status }) => {
          if (this.payload?.stream) {
            this.payload.stream.status = status;
          }
          this.markMutated();
          this.messageService.success('Stream is now live.');
        },
        error: () => this.messageService.error('Failed to start live stream. Please try again.'),
      });
  }

  public syncStatus(): void {
    this.activeAction.set('sync');
    this.streamApi
      .syncStreamById(this.data.stream.id)
      .pipe(finalize(() => this.activeAction.set(null)))
      .subscribe({
        next: ({ status }) => {
          if (this.payload?.stream) {
            this.payload.stream.status = status;
          }
          this.markMutated();
          this.messageService.success(`Status synced: ${liveStreamStatusLabel(status)}`);
        },
        error: () => this.messageService.error('Failed to sync stream status. Please try again.'),
      });
  }

  public end(): void {
    this.activeAction.set('end');
    this.streamApi
      .endStreamById(this.data.stream.id)
      .pipe(finalize(() => this.activeAction.set(null)))
      .subscribe({
        next: () => {
          if (this.payload?.stream) {
            this.payload.stream.status = 'ended';
          }
          this.markMutated();
          this.messageService.success('Stream ended.');
        },
        error: () => this.messageService.error('Failed to end live stream. Please try again.'),
      });
  }

  public newRtmpSetup(): void {
    if (this.isLive) {
      return;
    }

    if (!this.form.getRawValue().youtube_stream_key_id) {
      this.form.get('youtube_stream_key_id')?.markAsTouched();
      this.messageService.error('Select which encoder/rig this session will use first.');
      return;
    }

    const runSetup = () => {
      this.activeAction.set('setup');
      const value = this.form.getRawValue();

      this.streamApi
        .setupYoutubeStream(this.data.stream.id, {
          title: value.title.trim(),
          description: value.description?.trim() || null,
          youtube_stream_key_id: value.youtube_stream_key_id,
        })
        .pipe(finalize(() => this.activeAction.set(null)))
        .subscribe({
          next: (payload) => {
            this.payload = payload;
            this.patchForm(payload);
            this.markMutated();
            this.messageService.success('New RTMP setup created. Copy credentials into OBS or vMix.');
          },
          error: () => this.messageService.error('Failed to create new RTMP setup. Please try again.'),
        });
    };

    if (this.stream?.provider_stream_id) {
      this.messageService
        .prompt(
          'Replace Stream Setup?',
          'This will delete the current YouTube broadcast and create a new one bound to the selected key.',
          { acceptText: 'Replace', rejectText: 'Cancel' }
        )
        .afterClosed()
        .subscribe((ok) => {
          if (ok) {
            runSetup();
          }
        });
      return;
    }

    runSetup();
  }

  public remove(): void {
    this.messageService
      .prompt('Delete Stream', 'Remove this live stream from Tapeya?', {
        acceptText: 'Delete',
        rejectText: 'Cancel',
        danger: true,
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) {
          return;
        }

        this.activeAction.set('delete');
        this.streamApi
          .deleteStreamById(this.data.stream.id)
          .pipe(finalize(() => this.activeAction.set(null)))
          .subscribe({
            next: () => {
              this.messageService.success('Stream deleted.');
              this.dialogRef.close(true);
            },
            error: () => this.messageService.error('Failed to delete live stream. Please try again.'),
          });
      });
  }

  public copyField(field: CopyField, value: string | null | undefined): void {
    if (!value?.trim()) {
      return;
    }

    void navigator.clipboard.writeText(value).then(() => {
      this.copiedField = field;
      this.messageService.info('Copied To Clipboard', { durationMs: 2000 });
      setTimeout(() => {
        if (this.copiedField === field) {
          this.copiedField = null;
        }
      }, 2500);
    });
  }

  private patchForm(payload: LiveStreamPayload): void {
    const stream = payload.stream;
    if (!stream) {
      return;
    }

    this.originalHasThumbnail = !!payload.has_custom_thumbnail;

    this.form.patchValue({
      title: stream.title ?? '',
      description: stream.description ?? '',
      streaming_url: stream.streaming_url ?? '',
      youtube_stream_key_id: stream.youtube_stream_key_id ?? null,
      thumbnail:
        payload.thumbnail_url && payload.has_custom_thumbnail
          ? ({ files: [], existingUrls: [payload.thumbnail_url] } as FileUploadValue)
          : null,
    });
  }

  private applyProviderValidators(): void {
    const urlControl = this.form.get('streaming_url');
    if (!urlControl) {
      return;
    }

    if (this.isExternal) {
      urlControl.setValidators([Validators.required, Validators.maxLength(2048)]);
    } else {
      urlControl.setValidators([Validators.maxLength(2048)]);
    }

    urlControl.updateValueAndValidity({ emitEvent: false });
  }

  private markMutated(): void {
    this.mutated = true;
  }
}
