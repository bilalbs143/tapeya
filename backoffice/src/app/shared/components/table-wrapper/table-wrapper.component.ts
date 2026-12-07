import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/**
 * Scroll + loading chrome for list tables.
 * Drag-to-scroll was removed — it forced app-wide CD on every mousemove and
 * blocked selecting cell text (IDs, emails) unless Shift was held.
 */
@Component({
  selector: 'app-table-wrapper',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  templateUrl: './table-wrapper.component.html',
  styleUrl: './table-wrapper.component.scss',
})
export class TableWrapperComponent {
  /**
   * Slim top indeterminate bar for"refreshing existing rows".
   */
  @Input() public loading = false;
}
