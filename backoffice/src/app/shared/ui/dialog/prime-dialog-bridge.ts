import { DynamicDialogRef } from 'primeng/dynamicdialog';
import { Observable } from 'rxjs';

import { AppDialogRef } from './dialog.tokens';

/** Wrap PrimeNG DynamicDialogRef as our kit-agnostic AppDialogRef. */
export function wrapDynamicDialogRef<R = unknown>(ref: DynamicDialogRef): AppDialogRef<R> {
  return {
    close: (result?: R) => ref.close(result),
    afterClosed: () => ref.onClose as Observable<R | undefined>,
  };
}
