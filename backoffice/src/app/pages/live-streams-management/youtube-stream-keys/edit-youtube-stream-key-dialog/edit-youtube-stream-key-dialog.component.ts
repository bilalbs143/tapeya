import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { InputText } from 'primeng/inputtext';
import { ToggleSwitch } from 'primeng/toggleswitch';

import { LiveStreamService, type YoutubeStreamKeyDetail } from 'src/app/services/live-stream.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface EditYoutubeStreamKeyDialogData {
  keyId: number;
}

type CopyField = 'rtmp' | 'key';
type KeyAction = 'save';

@Component({
  selector: 'app-edit-youtube-stream-key-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, InputText, ToggleSwitch, TablerIconsModule, CommonSharedModule, FormFieldComponent],
  templateUrl: './edit-youtube-stream-key-dialog.component.html',
})
export class EditYoutubeStreamKeyDialogComponent implements OnInit {
  public readonly dialogRef = injectDialogRef();
  public readonly data = injectDialogData<EditYoutubeStreamKeyDialogData>();
  private readonly streamApi = inject(LiveStreamService);
  private readonly messageService = inject(MessageService);
  private readonly fb = inject(FormBuilder);

  public key: YoutubeStreamKeyDetail | null = null;
  public readonly loading = signal(true);
  public form!: FormGroup;
  public readonly activeAction = signal<KeyAction | null>(null);
  public copiedField: CopyField | null = null;
  public submitted = false;
  private mutated = false;

  public ngOnInit(): void {
    this.form = this.fb.group({
      title: ['', [Validators.required, Validators.maxLength(100)]],
      is_active: [true],
    });

    this.loadKey();
  }

  public get inUse(): boolean {
    return this.key?.in_use ?? false;
  }

  public loadKey(): void {
    this.loading.set(true);
    this.streamApi.getYoutubeStreamKey(this.data.keyId).subscribe({
      next: (key) => {
        this.key = key;
        this.form.patchValue({ title: key.title, is_active: key.is_active });
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.messageService.httpError(err, 'Failed to load stream key.');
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
    const { title, is_active } = this.form.getRawValue();

    this.streamApi.updateYoutubeStreamKey(this.data.keyId, { title: (title as string).trim(), is_active }).subscribe({
      next: (updated) => {
        this.activeAction.set(null);
        this.mutated = true;
        if (this.key) {
          this.key = { ...this.key, ...updated };
        }
        this.messageService.success('Stream key updated.');
      },
      error: (err: unknown) => {
        this.activeAction.set(null);
        this.messageService.httpError(err);
      },
    });
  }

  public copyField(field: CopyField, value: string | null | undefined): void {
    if (!value?.trim()) {
      return;
    }
    void navigator.clipboard.writeText(value).then(() => {
      this.copiedField = field;
      this.messageService.info('Copied to clipboard', { durationMs: 2000 });
      setTimeout(() => {
        if (this.copiedField === field) {
          this.copiedField = null;
        }
      }, 2500);
    });
  }

  public close(): void {
    this.dialogRef.close(this.mutated);
  }
}
