import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { Button } from 'primeng/button';
import type { ButtonSeverity, ButtonSize } from 'primeng/types/button';

/**
 * Thin wrapper over PrimeNG `p-button`. Keeps the existing variant API so call
 * sites stay stable; look/feel comes from Aura (no custom button SCSS).
 *
 * Variants:
 * - primary — solid primary; ONE per view / dialog footer
 * - secondary — outlined secondary (Cancel, Search, Export, Filters)
 * - ghost — text secondary (Clear, tertiary)
 * - danger — outlined danger (row Delete, Archive)
 * - danger-solid — solid danger; confirmation dialogs only
 *
 * Default is secondary — primary must be opted into explicitly.
 */
export type UiButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid';
export type UiButtonSize = 'sm' | 'md';

@Component({
  selector: 'app-ui-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  host: {
    class: 'max-w-full align-middle',
    // `inline-flex` shrink-wraps children on the main axis, so fluid/full-width
    // buttons must be a block host or the inner p-button stays content-sized.
    '[class.inline-flex]': '!block()',
    '[class.block]': 'block()',
    '[class.w-full]': 'block()',
  },
  template: `
    <p-button
      [type]="type()"
      [disabled]="disabled() || loading()"
      [loading]="loading()"
      [severity]="severity()"
      [outlined]="outlined()"
      [text]="text()"
      [size]="primeSize()"
      [fluid]="block() || undefined"
      [attr.aria-busy]="loading() ? 'true' : null"
      [class.w-full]="block()"
      [styleClass]="block() ? 'w-full' : 'max-w-full'"
      (onClick)="action.emit($event)"
    >
      <ng-content />
    </p-button>
  `,
})
export class UiButtonComponent {
  private readonly host = inject(ElementRef<HTMLElement>);

  /** Default is secondary — primary must be explicit. */
  public readonly variant = input<UiButtonVariant>('secondary');
  public readonly size = input<UiButtonSize>('md');
  public readonly disabled = input(false, { transform: booleanAttribute });
  public readonly loading = input(false, { transform: booleanAttribute });
  /**
   * When true, focus this button after render (replaces Material cdkFocusInitial).
   * Prefer Cancel on destructive prompts so Enter does not confirm by accident.
   */
  public readonly focusInitial = input(false, { transform: booleanAttribute });
  public readonly block = input(false, { transform: booleanAttribute });
  /** On-air / active catalog command styling — solid primary when selected. */
  public readonly selected = input(false, { transform: booleanAttribute });
  public readonly type = input<'button' | 'submit'>('button');

  /** Prefer `(action)` over host `(click)` so disabled state is authoritative. */
  public readonly action = output<Event>();

  public readonly severity = computed<ButtonSeverity>(() => {
    if (this.selected() || this.variant() === 'primary') {
      return 'primary';
    }
    if (this.variant() === 'danger' || this.variant() === 'danger-solid') {
      return 'danger';
    }
    return 'secondary';
  });

  public readonly outlined = computed(() => {
    if (this.selected()) {
      return false;
    }
    const v = this.variant();
    return v === 'secondary' || v === 'danger';
  });

  public readonly text = computed(() => !this.selected() && this.variant() === 'ghost');

  public readonly primeSize = computed<ButtonSize | undefined>(() => (this.size() === 'sm' ? 'small' : undefined));

  constructor() {
    afterNextRender(() => {
      if (!this.focusInitial()) {
        return;
      }
      this.host.nativeElement.querySelector('button')?.focus();
    });
  }
}
