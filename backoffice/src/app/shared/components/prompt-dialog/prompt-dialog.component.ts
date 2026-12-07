import { Component } from '@angular/core';

import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';

export interface PromptDialogData {
  title: string;
  message: string;
  acceptBtnText?: string;
  rejectBtnText?: string;
  onlyCancel?: boolean;
  rejectBtn?: boolean;
  /** Destructive confirm — Cancel gets autofocus; accept uses danger-solid. */
  danger?: boolean;
}

@Component({
  selector: 'app-prompt-dialog',
  standalone: true,
  imports: [CommonSharedModule],
  templateUrl: './prompt-dialog.component.html',
})
export class PromptDialogComponent {
  public readonly data = injectDialogData<PromptDialogData>();
  public readonly dialogRef = injectDialogRef<boolean>();

  public cancel(): void {
    this.dialogRef.close(false);
  }

  public accept(): void {
    this.dialogRef.close(true);
  }
}
