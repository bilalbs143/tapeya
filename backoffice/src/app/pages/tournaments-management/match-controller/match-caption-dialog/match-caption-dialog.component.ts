import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';

import { MatchGraphicService, type MatchGraphicCaption } from 'src/app/services/match-graphic.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface MatchCaptionDialogData {
  matchId: number;
  caption?: MatchGraphicCaption | null;
}

@Component({
  selector: 'app-match-caption-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, InputText, Textarea, CommonSharedModule, FormFieldComponent],
  templateUrl: './match-caption-dialog.component.html',
})
export class MatchCaptionDialogComponent {
  private readonly fb = inject(FormBuilder);
  public readonly dialogRef = injectDialogRef();
  private readonly graphicService = inject(MatchGraphicService);
  private readonly messageService = inject(MessageService);
  public readonly data = injectDialogData<MatchCaptionDialogData>();

  public readonly saving = signal(false);

  public readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(500)]],
    description: ['', [Validators.required, Validators.maxLength(20000)]],
  });

  constructor() {
    const c = this.data.caption;
    if (c) {
      this.form.patchValue({ title: c.title, description: c.description });
    }
  }

  public deleteCaption(): void {
    const existing = this.data.caption;
    if (!existing || this.saving()) {
      return;
    }
    this.messageService
      .prompt('Delete Caption', `Remove"${existing.title}"?`, { acceptText: 'Delete', rejectText: 'Cancel', danger: true })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) {
          return;
        }
        this.saving.set(true);
        this.graphicService.deleteCaption(this.data.matchId, existing.id).subscribe({
          next: () => {
            this.saving.set(false);
            this.dialogRef.close(true);
          },
          error: (err: unknown) => {
            this.saving.set(false);
            this.messageService.httpError(err);
          },
        });
      });
  }

  public save(): void {
    if (this.form.invalid || this.saving()) {
      return;
    }
    const v = this.form.getRawValue();
    const matchId = this.data.matchId;
    const existing = this.data.caption;

    this.saving.set(true);
    const req = existing
      ? this.graphicService.updateCaption(matchId, existing.id, v)
      : this.graphicService.createCaption(matchId, v);

    req.subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogRef.close(true);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.messageService.httpError(err);
      },
    });
  }
}
