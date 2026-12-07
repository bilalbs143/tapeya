import { inject } from '@angular/core';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';

import { AppDialogRef } from './dialog.tokens';
import { wrapDynamicDialogRef } from './prime-dialog-bridge';

/**
 * Resolve dialog data from PrimeNG DynamicDialogConfig.
 */
export function injectDialogData<T = unknown>(): T {
  const config = inject(DynamicDialogConfig, { optional: true });
  if (config) {
    return config.data as T;
  }
  throw new Error('No dialog data in injector (DynamicDialogConfig). Open via MessageService.openDialog.');
}

/**
 * Resolve dialog ref from PrimeNG DynamicDialogRef.
 */
export function injectDialogRef<R = unknown>(): AppDialogRef<R> {
  const ref = inject(DynamicDialogRef, { optional: true });
  if (ref) {
    return wrapDynamicDialogRef<R>(ref);
  }
  throw new Error('No dialog ref in injector (DynamicDialogRef). Open via MessageService.openDialog.');
}
