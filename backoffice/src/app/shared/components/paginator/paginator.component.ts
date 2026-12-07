import { BreakpointObserver } from '@angular/cdk/layout';
import { booleanAttribute, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Paginator, type PaginatorState } from 'primeng/paginator';
import { map } from 'rxjs/operators';

import { PAGINATOR_CONFIG } from '../../config/paginator.config';
import { EmptyDataMessageComponent } from '../empty-data-message/empty-data-message.component';

import { mapPrimePageEvent } from './map-prime-page-event';
import type { PageEvent } from './page-event';

export type { PageEvent } from './page-event';

const MOBILE_PAGINATOR = '(max-width: 767px)';

@Component({
  selector: 'app-paginator',
  standalone: true,
  imports: [Paginator, EmptyDataMessageComponent],
  templateUrl: './paginator.component.html',
  styleUrl: './paginator.component.scss',
})
export class PaginatorComponent {
  private readonly config = inject(PAGINATOR_CONFIG);
  private readonly isMobile = toSignal(
    inject(BreakpointObserver)
      .observe(MOBILE_PAGINATOR)
      .pipe(map((state) => state.matches)),
    { initialValue: false }
  );

  @Input() public length: number = 0;
  @Input() public pageIndex: number = 0;
  @Input() public pageSize: number = this.config.pageSize;
  @Input() public pageSizeOptions: number[] = this.config.pageSizeOptions;
  @Input() public showFirstLastButtons: boolean = this.config.showFirstLastButtons;
  @Input() public ariaLabel: string = 'Select Page';
  @Input({ transform: booleanAttribute }) public loading = false;
  @Input() public showNoRecMessage: boolean = true;
  @Input() public noRecMessage: string = 'No Data Available';
  @Input() public noRecDescription: string = 'Try adjusting your filters or search terms.';
  @Input() public noRecIcon: string = 'search-off';
  @Input() public noRecActionLabel: string | null = null;

  @Input({ transform: booleanAttribute }) public error = false;
  @Input() public errorMessage = 'Could not load this list';
  @Input() public errorDescription = 'Check your connection and try again.';
  @Input() public retryLabel = 'Retry';

  @Output() public readonly page = new EventEmitter<PageEvent>();
  @Output() public readonly noRecAction = new EventEmitter<void>();
  @Output() public readonly retry = new EventEmitter<void>();

  public get effectiveShowFirstLast(): boolean {
    return !this.isMobile() && this.showFirstLastButtons;
  }

  public get effectiveRowsPerPageOptions(): number[] | undefined {
    return this.isMobile() ? undefined : this.pageSizeOptions;
  }

  public get first(): number {
    return this.pageIndex * this.pageSize;
  }

  public get rangeLabel(): string {
    if (!this.length) return 'Showing 0 of 0';
    const start = this.pageIndex * this.pageSize + 1;
    const end = Math.min(this.length, (this.pageIndex + 1) * this.pageSize);
    return `Showing ${start}–${end} of ${this.length}`;
  }

  public onPrimePage(event: PaginatorState): void {
    this.page.emit(mapPrimePageEvent(event, this.length, this.pageSize, this.pageIndex));
  }
}
