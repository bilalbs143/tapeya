import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { finalize, type Observable } from 'rxjs';

import { liveStreamStatusLabel } from '../live-stream.utils';

import { CreateYoutubeStreamKeyDialogComponent } from 'src/app/pages/live-streams-management/youtube-stream-keys/create-youtube-stream-key-dialog/create-youtube-stream-key-dialog.component';
import { LiveStreamService, type LiveStreamPayload, type YoutubeStreamKey } from 'src/app/services/live-stream.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface LiveStreamDialogData {
  matchId: number;
  homeTeamName: string;
  awayTeamName: string;
  onStreamMutated?: () => void;
}

type StreamAction = 'sync' | 'start' | 'end' | 'delete';
type CopyField = 'rtmp' | 'key' | 'backup';

@Component({
  selector: 'app-live-stream-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, Button, InputText, Select, TablerIconsModule, CommonSharedModule, FormFieldComponent],
  templateUrl: './live-stream-dialog.component.html',
})
export class LiveStreamDialogComponent implements OnInit {
  public readonly dialogRef = injectDialogRef();
  private readonly streamApi = inject(LiveStreamService);
  private readonly messageService = inject(MessageService);
  public readonly data = injectDialogData<LiveStreamDialogData>();

  public payload: LiveStreamPayload | null = null;
  public readonly loading = signal(true);
  public readonly activeAction = signal<StreamAction | null>(null);
  public privacy: 'public' | 'unlisted' = 'public';
  public copiedField: CopyField | null = null;
  public availableKeys: YoutubeStreamKey[] = [];
  public readonly loadingKeys = signal(false);
  public youtubeStreamKeyId: number | null = null;

  public readonly privacyOptions = [
    { label: 'Public', value: 'public' as const },
    { label: 'Unlisted', value: 'unlisted' as const },
  ];

  private mutated = false;

  public ngOnInit(): void {
    this.loadStream();
  }

  public loadAvailableKeys(): void {
    this.loadingKeys.set(true);
    this.streamApi.listYoutubeStreamKeys().subscribe({
      next: (keys) => {
        const currentId = this.youtubeStreamKeyId;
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

  public get hasStream(): boolean {
    return !!this.stream;
  }

  public get isLive(): boolean {
    return this.stream?.status === 'live';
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

  public loadStream(): void {
    this.loading.set(true);
    this.streamApi.getStream(this.data.matchId).subscribe({
      next: (payload) => {
        this.payload = payload;
        this.youtubeStreamKeyId = payload.stream?.youtube_stream_key_id ?? null;
        this.loading.set(false);
        this.loadAvailableKeys();
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.messageService.httpError(err);
      },
    });
  }

  public startStream(): void {
    if (this.hasStream && !this.isLive) {
      this.messageService
        .prompt(
          'Replace Stream Setup?',
          'This will delete the current YouTube broadcast and create a new one bound to the selected key.',
          { acceptText: 'Replace', rejectText: 'Cancel' }
        )
        .afterClosed()
        .subscribe((ok) => {
          if (ok) {
            this.createStream();
          }
        });
      return;
    }

    this.createStream();
  }

  public endStream(): void {
    this.confirm(
      'End Stream',
      'Stop the YouTube broadcast? Viewers will see the stream as ended.',
      'End Stream',
      () => this.streamApi.endStream(this.data.matchId),
      () => {
        this.notifyStreamMutated();
        this.messageService.success('Stream Ended.');
        this.loadStream();
      },
      'end'
    );
  }

  public deleteStream(): void {
    this.confirm(
      'Delete Stream',
      'Remove this stream from Tapeya and delete the YouTube broadcast?',
      'Delete',
      () => this.streamApi.deleteStream(this.data.matchId),
      () => {
        this.notifyStreamMutated();
        this.messageService.success('Stream Deleted.');
        this.loadStream();
      },
      'delete'
    );
  }

  public syncStatus(): void {
    this.runAction(
      'sync',
      () => this.streamApi.syncStream(this.data.matchId),
      ({ status }) => {
        if (this.stream) {
          this.stream.status = status;
        }
        this.notifyStreamMutated();
        this.messageService.success(`Status Synced: ${liveStreamStatusLabel(status)}`);
      }
    );
  }

  public copyField(field: CopyField, value: string | null | undefined, input?: HTMLInputElement | null): void {
    if (!value?.trim()) {
      return;
    }
    void navigator.clipboard.writeText(value).then(
      () => this.onCopyFieldSuccess(field),
      () => this.onCopyFieldFailure(field, value, input)
    );
  }

  private onCopyFieldSuccess(field: CopyField): void {
    this.copiedField = field;
    this.messageService.info('Copied to clipboard', { durationMs: 2000 });
    setTimeout(() => {
      if (this.copiedField === field) {
        this.copiedField = null;
      }
    }, 2500);
  }

  private onCopyFieldFailure(field: CopyField, value: string, input?: HTMLInputElement | null): void {
    if (input && this.tryExecCommandCopy(input, value)) {
      this.onCopyFieldSuccess(field);
      return;
    }
    this.messageService.error('Could not copy to clipboard.');
  }

  private tryExecCommandCopy(input: HTMLInputElement, value: string): boolean {
    try {
      input.focus();
      input.select();
      input.setSelectionRange(0, value.length);
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }

  public close(): void {
    this.dialogRef.close(this.mutated);
  }

  private createStream(): void {
    if (!this.youtubeStreamKeyId) {
      this.messageService.error('Select which encoder/rig this session will use first.');
      return;
    }

    this.runAction(
      'start',
      () =>
        this.streamApi.createStream(this.data.matchId, {
          title: `${this.data.homeTeamName} vs ${this.data.awayTeamName}`,
          privacy: this.privacy,
          youtube_stream_key_id: this.youtubeStreamKeyId!,
        }),
      (payload) => {
        this.payload = payload;
        this.notifyStreamMutated();
        this.messageService.success('Stream created. Copy RTMP settings into OBS or vMix.');
      }
    );
  }

  private confirm<T>(
    title: string,
    message: string,
    confirmLabel: string,
    request: () => Observable<T>,
    onSuccess: (result: T) => void,
    action: StreamAction
  ): void {
    this.messageService
      .prompt(title, message, {
        acceptText: confirmLabel,
        rejectText: 'Cancel',
        danger: /^(end|delete|remove|replace)/i.test(confirmLabel),
      })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) {
          this.runAction(action, request, onSuccess);
        }
      });
  }

  private runAction<T>(action: StreamAction, request: () => Observable<T>, onSuccess: (result: T) => void): void {
    this.activeAction.set(action);
    request()
      .pipe(finalize(() => this.activeAction.set(null)))
      .subscribe({
        next: onSuccess,
        error: (err: unknown) => this.messageService.httpError(err),
      });
  }

  private notifyStreamMutated(): void {
    this.mutated = true;
    this.data.onStreamMutated?.();
  }
}
