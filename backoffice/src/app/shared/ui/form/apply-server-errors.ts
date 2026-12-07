import { HttpErrorResponse } from '@angular/common/http';
import { FormGroup } from '@angular/forms';

/**
 * Map Laravel-style 422 `{ errors: { field: string[] } }` onto FormGroup controls.
 * Keeps the dialog open and lets `app-form-field` show `server` messages.
 * Returns true when any field was updated.
 */
export function applyServerValidationErrors(form: FormGroup, error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse) || error.status !== 422) {
    return false;
  }

  const payload = error.error as { errors?: Record<string, unknown> } | null | undefined;
  const fieldErrors = payload?.errors;
  if (!fieldErrors || typeof fieldErrors !== 'object') {
    return false;
  }

  let applied = false;
  for (const [field, value] of Object.entries(fieldErrors)) {
    const control = form.get(field);
    if (!control) {
      continue;
    }
    const message = Array.isArray(value)
      ? value.find((v): v is string => typeof v === 'string')
      : typeof value === 'string'
        ? value
        : null;
    if (!message) {
      continue;
    }
    control.setErrors({ ...(control.errors ?? {}), server: message });
    control.markAsTouched();
    applied = true;
  }
  return applied;
}
