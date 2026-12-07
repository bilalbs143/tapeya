import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, Type, inject } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { MessageService as PrimeToastService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { EMPTY, Observable, filter, switchMap, take } from 'rxjs';

import { PromptDialogComponent } from 'src/app/shared/components/prompt-dialog/prompt-dialog.component';
import type { PromptDialogData } from 'src/app/shared/components/prompt-dialog/prompt-dialog.component';
import type { AppDialogRef } from 'src/app/shared/ui/dialog/dialog.tokens';
import { wrapDynamicDialogRef } from 'src/app/shared/ui/dialog/prime-dialog-bridge';

type MessageType = 'success' | 'error' | 'info' | 'warning';

export interface MessageOptions {
  durationMs?: number;
  /** Keep until the user dismisses (errors default to this). */
  sticky?: boolean;
}

/**
 * Which width tier to pick, by form complexity:
 * xs (400px) — confirmations only
 * sm (500px) — single-purpose, 1–3 fields
 * md (850px) — standard create/edit forms (the default)
 * lg (1150px) — rich-text editor, image gallery, or 8+ fields
 * xl (1300px) — dashboard-in-a-dialog only
 */
export type DialogWidth = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface OpenDialogOptions {
  disableClose?: boolean;
  widthSize?: DialogWidth;
  /** Override pixel width when a tier is not enough (e.g. avatar crop 480px). */
  width?: string;
  panelClass?: string | string[];
}

export interface PromptOptions {
  acceptText?: string;
  rejectText?: string;
  onlyCancel?: boolean;
  /** When false, hide the reject/cancel button. Default true. */
  rejectBtn?: boolean;
  widthSize?: DialogWidth;
  /** Destructive confirm — Cancel gets initial focus; accept uses danger-solid. */
  danger?: boolean;
}

/** Pixel widths for each DialogWidth tier (unit-tested). */
export const DIALOG_WIDTH_PX: Record<DialogWidth, string> = {
  xs: '400px',
  sm: '500px',
  md: '850px',
  lg: '1150px',
  xl: '1300px',
};

@Injectable({ providedIn: 'root' })
export class MessageService {
  private readonly toast = inject(PrimeToastService);
  private readonly dialogService = inject(DialogService);
  private readonly router = inject(Router);

  /** Open DynamicDialog refs — closed on every NavigationStart (Material parity). */
  private readonly openDialogRefs = new Set<DynamicDialogRef>();

  constructor() {
    this.router.events.pipe(filter((e): e is NavigationStart => e instanceof NavigationStart)).subscribe(() => {
      this.closeAllDialogs();
    });
  }

  /** Close every dialog opened through this service. */
  public closeAllDialogs(): void {
    for (const ref of [...this.openDialogRefs]) {
      ref.close();
    }
    this.openDialogRefs.clear();
  }

  /**
   * Opens a dialog with consistent width options and optional after-close callback.
   * Backed by PrimeNG DynamicDialog; feature dialogs use injectDialogData / injectDialogRef.
   */
  public openDialog<T, R = unknown>(
    dialogComponent: Type<T>,
    dialogData?: unknown,
    afterCloseCallback?: (response: R) => void,
    options?: OpenDialogOptions
  ): AppDialogRef<R> {
    const { disableClose = true, widthSize = 'md', width: widthOverride, panelClass } = options ?? {};
    const width = widthOverride ?? DIALOG_WIDTH_PX[widthSize];
    const data = dialogData ?? {};
    const styleClass = Array.isArray(panelClass) ? panelClass.join(' ') : (panelClass ?? '');

    const dynamicRef: DynamicDialogRef | null = this.dialogService.open(dialogComponent, {
      data,
      width,
      style: { width, maxWidth: `min(${width}, 95vw)` },
      modal: true,
      dismissableMask: !disableClose,
      closeOnEscape: !disableClose,
      closable: false,
      showHeader: false,
      duplicate: true,
      styleClass: styleClass || undefined,
      focusOnShow: true,
      focusTrap: true,
    });

    if (!dynamicRef) {
      throw new Error('DialogService.open returned null (duplicate dialog blocked).');
    }

    this.openDialogRefs.add(dynamicRef);
    dynamicRef.onClose.pipe(take(1)).subscribe({
      next: () => this.openDialogRefs.delete(dynamicRef),
      error: () => this.openDialogRefs.delete(dynamicRef),
    });

    const dialogRef = wrapDynamicDialogRef<R>(dynamicRef);

    if (afterCloseCallback) {
      dialogRef.afterClosed().subscribe({
        next: (response) => {
          if (response !== undefined && response !== null) {
            afterCloseCallback(response);
          }
        },
        error: (err) => {
          console.error('MessageService.openDialog afterClosed error:', err);
        },
      });
    }

    return dialogRef;
  }

  /**
   * Opens a prompt/confirmation dialog.
   * Prefer named `PromptOptions` over positional flags.
   */
  public prompt(title: string, message: string, options?: PromptOptions): AppDialogRef<boolean> {
    const {
      acceptText = 'Yes',
      rejectText = 'No',
      onlyCancel = false,
      rejectBtn = true,
      widthSize = 'xs',
      danger = false,
    } = options ?? {};

    const data: PromptDialogData = {
      title,
      message,
      acceptBtnText: acceptText,
      rejectBtnText: rejectText,
      onlyCancel,
      rejectBtn,
      danger,
    };
    return this.openDialog<PromptDialogComponent, boolean>(PromptDialogComponent, data, undefined, {
      widthSize,
      disableClose: true,
    });
  }

  /**
   * Opens a prompt dialog and runs an action if the user confirms.
   * On confirm: calls actionToExecute(rowData), shows success/error toast, then optional postActionCallback.
   */
  public openPromptDialog(
    title: string,
    message: string,
    confirmButtonText: string,
    cancelButtonText: string,
    actionToExecute: (rowData: unknown) => Observable<{ message?: string }>,
    rowData: unknown,
    postActionCallback?: () => void,
    options?: Pick<PromptOptions, 'danger' | 'widthSize'>
  ): void {
    this.prompt(title, message, {
      acceptText: confirmButtonText,
      rejectText: cancelButtonText,
      widthSize: options?.widthSize ?? 'sm',
      danger: options?.danger ?? true,
    })
      .afterClosed()
      .pipe(switchMap((result) => (result ? actionToExecute(rowData) : EMPTY)))
      .subscribe({
        next: (response) => {
          this.success(response?.message ?? 'Done.');
          postActionCallback?.();
        },
        error: (err: unknown) => {
          this.httpError(err);
        },
      });
  }

  private open(message: string, type: MessageType, options?: MessageOptions): void {
    const severity = type === 'warning' ? 'warn' : type;
    const sticky = options?.sticky ?? type === 'error';
    this.toast.add({
      severity,
      summary: type === 'success' ? 'Success' : type === 'error' ? 'Error' : type === 'warning' ? 'Warning' : 'Info',
      detail: message,
      sticky,
      life: sticky ? undefined : (options?.durationMs ?? 4000),
      styleClass: `app-toast app-toast--${type}`,
    });
  }

  public success(message: string, options?: MessageOptions): void {
    this.open(message, 'success', options);
  }

  public error(message: string, options?: MessageOptions): void {
    this.open(message, 'error', { sticky: true, ...options });
  }

  public info(message: string, options?: MessageOptions): void {
    this.open(message, 'info', options);
  }

  public warning(message: string, options?: MessageOptions): void {
    this.open(message, 'warning', options);
  }

  /**
   * Smart helper to display a message from an HttpErrorResponse.
   * For 422 (validation), shows all field errors. Otherwise uses message/error/errors or fallback.
   */
  public httpError(error: unknown, fallbackMessage = 'Something went wrong. Please try again.'): void {
    if (!(error instanceof HttpErrorResponse)) {
      this.error(fallbackMessage);
      return;
    }

    const data = error.error as Record<string, unknown> | null | undefined;

    if (error.status === 422) {
      const allMessages = this.collectValidationErrors(data);
      const message = allMessages.length > 0 ? allMessages.join('\n') : ((data?.['message'] as string) ?? fallbackMessage);
      this.error(message);
      return;
    }

    const messageFromBackend =
      (data?.['message'] as string) ??
      (data?.['error'] as string) ??
      (typeof data === 'string' ? data : null) ??
      this.extractFirstValidationError((data?.['errors'] as Record<string, unknown>) ?? null);

    this.error(messageFromBackend || fallbackMessage);
  }

  /** Exposed for unit tests. */
  public formatValidationErrors(data: Record<string, unknown> | null | undefined): string[] {
    return this.collectValidationErrors(data);
  }

  private collectValidationErrors(data: Record<string, unknown> | null | undefined): string[] {
    const errors = (data?.['errors'] ?? data) as Record<string, unknown> | null | undefined;
    if (!errors || typeof errors !== 'object') {
      return [];
    }

    const messages: string[] = [];
    Object.values(errors).forEach((value) => {
      if (Array.isArray(value)) {
        value.forEach((msg) => {
          if (typeof msg === 'string') messages.push(msg);
        });
      } else if (typeof value === 'string') {
        messages.push(value);
      }
    });
    return messages;
  }

  private extractFirstValidationError(errors: Record<string, unknown> | null | undefined): string | null {
    const all = this.collectValidationErrors(errors ?? undefined);
    return all.length > 0 ? all[0] : null;
  }
}
