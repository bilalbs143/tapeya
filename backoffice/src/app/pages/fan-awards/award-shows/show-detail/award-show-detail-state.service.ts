import { Injectable, inject, signal } from '@angular/core';
import { Observable, finalize } from 'rxjs';

import { type AwardShowDetail, toastAwardError } from 'src/app/services/award-show.service';
import { MessageService, type PromptOptions } from 'src/app/services/message.service';

/**
 * Scoped to AwardShowDetailShellComponent via its providers array.
 * Holds the loaded show detail. Every admin write returns the full detail, so writes go through
 * `run()` / `confirmRun()`: one in-flight write at a time, the response replaces the detail
 * (shell header + every tab follow), and 422 rule violations are toasted.
 */
// eslint-disable-next-line @angular-eslint/use-injectable-provided-in -- must stay out of root: one instance per shell via `providers: [AwardShowDetailStateService]`
@Injectable()
export class AwardShowDetailStateService {
  private readonly messageService = inject(MessageService);
  private readonly showSignal = signal<AwardShowDetail | null>(null);

  public readonly show = this.showSignal.asReadonly();
  /** True while a write started through `run()` is in flight — bind it to disable actions. */
  public readonly isBusy = signal(false);

  public set(show: AwardShowDetail | null): void {
    this.showSignal.set(show);
  }

  public run(request$: Observable<{ data: AwardShowDetail }>): void {
    if (this.isBusy()) return;
    this.isBusy.set(true);
    request$.pipe(finalize(() => this.isBusy.set(false))).subscribe({
      next: (res) => this.set(res.data),
      error: (err: unknown) => toastAwardError(this.messageService, err),
    });
  }

  /** Ask first, then `run()` the write. */
  public confirmRun(
    title: string,
    message: string,
    options: PromptOptions,
    request: () => Observable<{ data: AwardShowDetail }>
  ): void {
    this.messageService
      .prompt(title, message, { rejectText: 'Cancel', ...options })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) this.run(request());
      });
  }
}
