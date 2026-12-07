import { booleanAttribute, Component, EventEmitter, Input, Output } from '@angular/core';

import { UiButtonComponent, UiButtonVariant } from 'src/app/shared/components/ui-button/ui-button.component';

@Component({
  selector: 'app-submit-button',
  standalone: true,
  imports: [UiButtonComponent],
  templateUrl: './submit-button.component.html',
  host: {
    '[class.block]': 'block',
    '[class.w-full]': 'block',
  },
})
export class SubmitButtonComponent {
  @Input({ transform: booleanAttribute }) public isSubmitting = false;
  @Input({ transform: booleanAttribute }) public disabled = false;
  /** No default — every call site must say what the button actually does ("Save Brand", not"Submit"). */
  @Input({ required: true }) public text!: string;
  @Input() public className = '';
  /** Full-width button (auth forms, mobile sheets). */
  @Input({ transform: booleanAttribute }) public block = false;
  /** Prefer primary for form saves; danger-solid for destructive confirms. */
  @Input() public variant: UiButtonVariant = 'primary';
  @Input({ transform: booleanAttribute }) public focusInitial = false;
  @Input() public buttonType: 'button' | 'submit' = 'submit';
  /** Fired for `buttonType="button"` actions outside a form. */
  @Output() public readonly action = new EventEmitter<void>();

  public onClick(): void {
    if (this.buttonType === 'button') {
      this.action.emit();
    }
  }
}
