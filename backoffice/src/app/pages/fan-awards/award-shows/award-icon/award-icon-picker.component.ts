import { ChangeDetectionStrategy, Component, computed, forwardRef, inject, signal } from '@angular/core';
import { type ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';

import type { AwardCategoryIcon } from 'src/app/services/award-show.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';

import { AwardIconComponent } from './award-icon.component';
import { AUTOMATIC_ICON, type AwardIconValue, BUILT_IN_ICONS, ICON_PROMPT, readIconFile } from './award-icons';

/** Pick a category icon: automatic, built in, or an uploaded SVG. */
@Component({
  selector: 'app-award-icon-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TablerIconsModule, CommonSharedModule, AwardIconComponent],
  templateUrl: './award-icon-picker.component.html',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AwardIconPickerComponent), multi: true }],
})
export class AwardIconPickerComponent implements ControlValueAccessor {
  private readonly messageService = inject(MessageService);

  public readonly value = signal<AwardIconValue>(AUTOMATIC_ICON);
  public readonly isDisabled = signal(false);
  public readonly problem = signal<string | null>(null);

  /** The uploaded icon joins the choices once there is one. */
  public readonly options = computed<{ icon: AwardCategoryIcon | null; label: string; svg: string | null }[]>(() => {
    const { svg } = this.value();
    return [
      { icon: null, label: 'Automatic', svg: null },
      ...BUILT_IN_ICONS,
      ...(svg ? [{ icon: 'custom' as const, label: 'Your Icon', svg }] : []),
    ];
  });

  private onChange: (value: AwardIconValue) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  public pick(icon: AwardCategoryIcon | null): void {
    this.set({ ...this.value(), icon });
  }

  public async upload(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    // Lets the same file be chosen again after fixing it.
    input.value = '';
    if (!file) return;
    const result = await readIconFile(file);
    if ('problem' in result) this.problem.set(result.problem);
    else this.set({ icon: 'custom', svg: result.svg });
  }

  /** A prompt for an AI tool that draws an icon this picker accepts. */
  public copyPrompt(): void {
    navigator.clipboard
      .writeText(ICON_PROMPT)
      .then(() => this.messageService.success('Prompt Copied. Replace the Part in { } Before You Use It.'))
      .catch(() => this.messageService.error('Failed to Copy Prompt.'));
  }

  private set(value: AwardIconValue): void {
    this.problem.set(null);
    this.value.set(value);
    this.onChange(value);
    this.onTouched();
  }

  public writeValue(value: AwardIconValue | null): void {
    this.value.set(value ?? AUTOMATIC_ICON);
  }

  public registerOnChange(fn: (value: AwardIconValue) => void): void {
    this.onChange = fn;
  }

  public registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  public setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }
}
