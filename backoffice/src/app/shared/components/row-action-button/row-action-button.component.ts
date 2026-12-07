import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { type Params, RouterLink } from '@angular/router';
import { Button, ButtonDirective } from 'primeng/button';

/**
 * Dense icon action — PrimeNG text + rounded `p-button` (or `pButton` on a link).
 */
@Component({
  selector: 'app-row-action-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, ButtonDirective, RouterLink, NgTemplateOutlet],
  host: {
    class: 'inline-flex align-middle',
  },
  // Angular projects default content into ONE <ng-content> only (the last one
  // declared), so two branch-level slots left the router-link variant empty.
  // Capture the icon once and stamp it into whichever branch renders.
  template: `
    <ng-template #content><ng-content /></ng-template>
    @if (routerLink(); as link) {
      <a
        pButton
        class="row-action-btn"
        [text]="true"
        [rounded]="true"
        [severity]="danger() ? 'danger' : 'secondary'"
        [routerLink]="link"
        [queryParams]="queryParams()"
        [attr.aria-label]="ariaLabel()"
        [attr.aria-disabled]="disabled() ? 'true' : null"
        [attr.tabindex]="disabled() ? -1 : null"
        [class.pointer-events-none]="disabled()"
        [class.opacity-40]="disabled()"
      >
        <ng-container [ngTemplateOutlet]="content" />
      </a>
    } @else {
      <p-button
        type="button"
        [text]="true"
        [rounded]="true"
        [severity]="danger() ? 'danger' : 'secondary'"
        styleClass="row-action-btn"
        [disabled]="disabled()"
        [ariaLabel]="ariaLabel()"
        (onClick)="action.emit($event)"
      >
        <ng-container [ngTemplateOutlet]="content" />
      </p-button>
    }
  `,
})
export class RowActionButtonComponent {
  public readonly ariaLabel = input.required<string>();
  public readonly danger = input(false, { transform: booleanAttribute });
  public readonly disabled = input(false, { transform: booleanAttribute });
  /** When set, renders an accessible link styled as a Prime icon button. */
  public readonly routerLink = input<string | readonly unknown[] | null>(null);
  public readonly queryParams = input<Params | null>(null);
  public readonly action = output<Event>();
}
