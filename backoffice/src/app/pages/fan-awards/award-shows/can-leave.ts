import type { CanDeactivateFn } from '@angular/router';
import { type Observable, map } from 'rxjs';

import type { MessageService } from 'src/app/services/message.service';

/** A page or tab whose unsaved edits are lost when it closes. */
export interface CanLeave {
  canLeave(): boolean | Observable<boolean>;
}

/** The page is null when it was already closed (e.g. the show was just deleted). */
export const canLeaveGuard: CanDeactivateFn<CanLeave | null> = (page) => page?.canLeave() ?? true;

export function confirmDiscard(messageService: MessageService, title: string, message: string): Observable<boolean> {
  return messageService
    .prompt(title, message, { acceptText: 'Discard', rejectText: 'Keep Editing', danger: true })
    .afterClosed()
    .pipe(map((discard) => !!discard));
}
