import { ChangeDetectionStrategy, Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AutoComplete } from 'primeng/autocomplete';
import { Checkbox } from 'primeng/checkbox';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Paginator } from 'primeng/paginator';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { ToggleSwitch } from 'primeng/toggleswitch';

/**
 * Mounts common PrimeNG controls once in idle time after login so their
 * lazy `<style>` tags exist before the first list page paints (avoids
 * border/background flash while inputtext/select/table CSS arrives).
 */
@Component({
  selector: 'app-primeng-style-preload',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, InputText, Select, TableModule, Paginator, DatePicker, ToggleSwitch, Checkbox, AutoComplete],
  template: `
    @if (ready()) {
      <div
        class="pointer-events-none fixed -left-[9999px] top-0 size-px overflow-hidden opacity-0"
        aria-hidden="true"
        inert
        hidden
      >
        <input pInputText type="text" />
        <p-select [options]="emptyOptions" />
        <p-table [value]="emptyRows" />
        <p-paginator [rows]="10" [totalRecords]="0" />
        <p-datepicker />
        <p-toggleswitch [(ngModel)]="toggleValue" />
        <p-checkbox [binary]="true" [(ngModel)]="checkValue" />
        <p-autocomplete [(ngModel)]="autoValue" [suggestions]="emptyOptions" />
      </div>
    }
  `,
})
export class PrimengStylePreloadComponent implements OnInit {
  public readonly ready = signal(false);

  public readonly emptyOptions: { label: string; value: string }[] = [];
  public readonly emptyRows: { id: number }[] = [];
  public toggleValue = false;
  public checkValue = false;
  public autoValue = '';

  public ngOnInit(): void {
    const schedule =
      typeof window !== 'undefined' && 'requestIdleCallback' in window
        ? (cb: () => void) => window.requestIdleCallback(() => cb(), { timeout: 2000 })
        : (cb: () => void) => setTimeout(cb, 1);
    schedule(() => this.ready.set(true));
  }
}
