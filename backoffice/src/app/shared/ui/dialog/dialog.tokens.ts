import { Observable } from 'rxjs';

/**
 * Kit-agnostic dialog close handle returned by MessageService.
 * Feature code should use injectDialogRef() / injectDialogData() (PrimeNG DynamicDialog).
 */
export interface AppDialogRef<R = unknown> {
  close(result?: R): void;
  afterClosed(): Observable<R | undefined>;
}
