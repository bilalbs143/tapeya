import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, forwardRef, input, signal } from '@angular/core';
import { type ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

import { AwardIconComponent } from '../award-icon/award-icon.component';
import { type AwardIconValue, categoryIconSvg, iconPayload } from '../award-icon/award-icons';

/** The app's own category colours, in the order it gives them out (`--c-award-accent-*` in the app's index.css). */
const APP_COLORS = [
  { hex: '#4f9dff', label: 'Blue' },
  { hex: '#9ed84a', label: 'Green' },
  { hex: '#ff9d47', label: 'Orange' },
  { hex: '#a78bfa', label: 'Purple' },
  { hex: '#ff7a8a', label: 'Pink' },
];

/** Pick a category colour, shown on its icon as in the app. Null: the app gives one by position in the show. */
@Component({
  selector: 'app-award-color-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, AwardIconComponent],
  templateUrl: './award-color-picker.component.html',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AwardColorPickerComponent), multi: true }],
})
export class AwardColorPickerComponent implements ControlValueAccessor {
  /** The category's icon, to preview each colour on. */
  public readonly icon = input.required<AwardIconValue>();

  public readonly colors = APP_COLORS;
  public readonly automaticFill = `conic-gradient(${APP_COLORS.map((c) => c.hex).join(', ')}, ${APP_COLORS[0].hex})`;
  public readonly value = signal<string | null>(null);
  public readonly isDisabled = signal(false);

  public readonly iconSvg = computed(() => categoryIconSvg(iconPayload(this.icon())));
  /** Set only when the colour isn't one of the app's. */
  public readonly customColor = computed(() => {
    const value = this.value();
    return value && !APP_COLORS.some((c) => c.hex === value) ? value : null;
  });

  private onChange: (value: string | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  public pick(value: string | null): void {
    this.value.set(value);
    this.onChange(value);
    this.onTouched();
  }

  protected optionClass(selected: boolean): string {
    const base = 'flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-sm border px-1 py-2 text-xs';
    return `${base} ${selected ? 'border-primary bg-light-secondary font-semibold' : 'border-border bg-transparent text-muted'}`;
  }

  public writeValue(value: string | null): void {
    this.value.set(value?.toLowerCase() ?? null);
  }

  public registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }

  public registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  public setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }
}
