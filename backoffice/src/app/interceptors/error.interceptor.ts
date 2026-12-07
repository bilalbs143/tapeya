import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs/operators';

import { AuthService } from '../services/auth.service';
import { MessageService } from '../services/message.service';
import { isAuthenticationPath } from '../utils/return-url.util';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const messages = inject(MessageService);

  return next(req).pipe(
    tap({
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse) {
          if (error.status === 401) {
            if (auth.isAuthenticated()) {
              auth.logout({ returnUrl: router.url });
              messages.error('Your session has expired. Please sign in again.');
            } else if (!isAuthenticationPath(router.url)) {
              void router.navigate(['/authentication/login'], { replaceUrl: true });
            }
            return;
          }

          // 422 belongs on form fields (applyServerValidationErrors) — not a global toast.
          if (error.status === 422) {
            return;
          }

          messages.httpError(error);
        }
      },
    })
  );
};
