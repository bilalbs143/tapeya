import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** A category icon in the text colour. The SVG is only a mask, as in the app, so its code never runs. */
@Component({
  selector: 'app-award-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: { class: 'inline-block size-5 shrink-0 bg-current', 'aria-hidden': 'true', '[style.mask]': 'mask()' },
})
export class AwardIconComponent {
  public readonly svg = input.required<string>();
  protected readonly mask = computed(
    () => `url("data:image/svg+xml,${encodeURIComponent(this.svg())}") center / contain no-repeat`
  );
}
