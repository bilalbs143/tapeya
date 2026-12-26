import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { finalize } from 'rxjs/operators';

import { AwardShowService, toastAwardError } from 'src/app/services/award-show.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

type StartFrom = 'blank' | 'copy';

const START_OPTIONS: { value: StartFrom; label: string }[] = [
  { value: 'blank', label: 'Blank' },
  { value: 'copy', label: 'Copy of a Show' },
];

/** The page to open next: the new blank show, or the duplicate page of the picked one. */
export interface CreateAwardShowDialogResult {
  id: number;
  page: 'overview' | 'duplicate';
}

/** New show: blank (created here), or a copy (edited and created on the duplicate page). */
@Component({
  selector: 'app-create-award-show-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CommonSharedModule, FormFieldComponent, InputText, Select, SelectButton],
  templateUrl: './create-award-show-dialog.component.html',
})
export class CreateAwardShowDialogComponent {
  private readonly showService = inject(AwardShowService);
  private readonly messageService = inject(MessageService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public readonly startOptions = START_OPTIONS;
  public readonly copying = signal(false);
  public readonly isSubmitting = signal(false);

  public readonly start = this.fb.nonNullable.control<StartFrom>('blank');
  public readonly name = this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(191)]);
  public readonly sourceId = this.fb.control<number | null>(null, [Validators.required]);
  public readonly form = this.fb.group({ start: this.start, name: this.name, source_id: this.sourceId });

  /** Shows to copy from, newest first (only loaded when "Copy of a Show" is picked). */
  public readonly sourceOptions = signal<{ id: number; name: string }[]>([]);
  public readonly sourcesLoading = signal(false);

  constructor() {
    this.start.valueChanges.pipe(takeUntilDestroyed()).subscribe((start) => {
      this.copying.set(start === 'copy');
      if (start === 'copy' && !this.sourceOptions().length) this.loadSourceOptions();
    });
  }

  public onSubmit(): void {
    if (this.copying()) {
      if (this.sourceId.value !== null) this.close({ id: this.sourceId.value, page: 'duplicate' });
      return;
    }
    if (this.name.invalid) {
      this.name.markAsTouched();
      return;
    }

    this.isSubmitting.set(true);
    this.showService
      .create({ name: this.name.value.trim() })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (res) => this.close({ id: res.data.id, page: 'overview' }),
        error: (err: unknown) => {
          if (!applyServerValidationErrors(this.form, err)) toastAwardError(this.messageService, err);
        },
      });
  }

  private close(result: CreateAwardShowDialogResult): void {
    this.dialogRef.close(result);
  }

  private loadSourceOptions(): void {
    this.sourcesLoading.set(true);
    this.showService
      .getList({ sort: '-id', per_page: 100 })
      .pipe(finalize(() => this.sourcesLoading.set(false)))
      .subscribe({
        next: (res) => this.sourceOptions.set(res.data.map((s) => ({ id: s.id, name: s.name }))),
        error: (err: unknown) => toastAwardError(this.messageService, err),
      });
  }
}
