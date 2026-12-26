import {
  AfterContentChecked,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectorRef,
  Component,
  contentChild,
  DestroyRef,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import { AbstractControl, FormGroupDirective, NgControl, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';

import { validationMessageFor } from './validation-messages';

/**
 * Label + control + error text.
 * Errors show when the control is touched/dirty or the parent form was submitted
 * (Material parity). PrimeNG does not provide this by itself.
 *
 * Labels are associated via `aria-labelledby` so PrimeNG comboboxes (p-select, etc.)
 * get an accessible name — wrapping alone does not name `role="combobox"`.
 */
@Component({
  selector: 'app-form-field',
  template: `
    <div class="app-form-field flex flex-col gap-1 text-sm">
      @if (label()) {
        <span class="app-form-field__label" [id]="labelId">
          {{ label() }}
          @if (isRequired) {
            <span class="text-error" aria-hidden="true">*</span>
          }
        </span>
      }
      <div class="app-form-field__control">
        <ng-content></ng-content>
      </div>
      @if (showError && errorText) {
        <span class="app-form-field__message text-error" [id]="errorId">{{ errorText }}</span>
      }
      @if (!showError && hint()) {
        <span class="app-form-field__message text-helper">{{ hint() }}</span>
      }
    </div>
  `,
})
export class FormFieldComponent implements AfterContentChecked {
  private static nextId = 0;

  private readonly uid = FormFieldComponent.nextId++;
  public readonly labelId = `app-ff-label-${this.uid}`;
  public readonly errorId = `app-ff-error-${this.uid}`;

  public readonly label = input('');
  public readonly hint = input('');
  /** Force required asterisk; otherwise inferred from Validators.required when possible. */
  public readonly required = input(false, { transform: booleanAttribute });
  /**
   * When true, treat the form as submitted (show errors even if untouched).
   * Also auto-detects parent `FormGroupDirective.submitted` when present.
   */
  public readonly submitted = input(false, { transform: booleanAttribute });
  /** Optional override instead of the shared validation map. */
  public readonly errorOverride = input<string | null>(null);

  private readonly ngControl = contentChild(NgControl);
  private readonly parentForm = inject(FormGroupDirective, { optional: true });
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly cdr = inject(ChangeDetectorRef);
  private watched: AbstractControl | null = null;
  private changes?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.changes?.unsubscribe());
    afterRenderEffect(() => {
      void this.label();
      void this.submitted();
      void this.errorOverride();
      void this.ngControl()?.control?.status;
      void this.ngControl()?.control?.touched;
      void this.parentForm?.submitted;
      this.syncControlA11y();
    });
  }

  /**
   * Touched and server errors change on the control, not on our inputs: redraw or the message never shows.
   * Checked on every pass because a page that rebuilds its form gives the same directive a new control.
   */
  public ngAfterContentChecked(): void {
    const control = this.ngControl()?.control ?? null;
    if (control === this.watched) return;
    this.watched = control;
    this.changes?.unsubscribe();
    this.changes = control?.events.subscribe(() => this.cdr.markForCheck());
    this.cdr.markForCheck();
  }

  public get formSubmitted(): boolean {
    return this.submitted() || !!this.parentForm?.submitted;
  }

  public get showError(): boolean {
    const control = this.ngControl()?.control;
    if (!control || !control.invalid) {
      return false;
    }
    return control.touched || control.dirty || this.formSubmitted;
  }

  public get errorText(): string | null {
    const override = this.errorOverride();
    if (override) {
      return override;
    }
    return validationMessageFor(this.ngControl()?.control?.errors ?? null);
  }

  public get isRequired(): boolean {
    if (this.required()) {
      return true;
    }
    const control = this.ngControl()?.control;
    return !!control?.hasValidator?.(Validators.required);
  }

  private syncControlA11y(): void {
    const controlHost = this.host.nativeElement.querySelector('.app-form-field__control');
    if (!controlHost) {
      return;
    }
    const selector = [
      'input:not([type="hidden"])',
      'textarea',
      'select',
      '[role="combobox"]',
      '[role="listbox"]',
      '[contenteditable="true"]',
      '.p-inputtext',
      '.p-select',
      '.p-multiselect',
      '.p-autocomplete',
      '.p-checkbox',
      '.p-toggleswitch',
      '.p-datepicker',
      '.p-inputwrapper',
    ].join(', ');
    const targets: HTMLElement[] = Array.from(controlHost.querySelectorAll(selector));
    const labelledBy = this.label() ? this.labelId : null;
    const describedBy = this.showError && this.errorText ? this.errorId : null;
    const invalid = this.showError;

    for (const el of targets) {
      if (labelledBy) {
        el.setAttribute('aria-labelledby', labelledBy);
      } else {
        el.removeAttribute('aria-labelledby');
      }
      if (describedBy) {
        el.setAttribute('aria-describedby', describedBy);
      } else {
        el.removeAttribute('aria-describedby');
      }
      el.setAttribute('aria-invalid', invalid ? 'true' : 'false');
    }
  }
}
