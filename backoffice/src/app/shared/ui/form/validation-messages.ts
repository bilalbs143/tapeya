/**
 * Shared validation-message map for app-form-field.
 * Keys match Angular Validator error names (and custom ones we add).
 */
export const VALIDATION_MESSAGES: Record<string, string | ((err: unknown) => string)> = {
  required: 'This field is required',
  email: 'Enter a valid email address',
  minlength: (err) => {
    const requiredLength = (err as { requiredLength?: number })?.requiredLength;
    return requiredLength ? `Enter at least ${requiredLength} characters` : 'Value is too short';
  },
  maxlength: (err) => {
    const requiredLength = (err as { requiredLength?: number })?.requiredLength;
    return requiredLength ? `Enter at most ${requiredLength} characters` : 'Value is too long';
  },
  min: (err) => {
    const min = (err as { min?: number })?.min;
    return min !== undefined ? `Must be at least ${min}` : 'Value is too small';
  },
  max: (err) => {
    const max = (err as { max?: number })?.max;
    return max !== undefined ? `Must be at most ${max}` : 'Value is too large';
  },
  pattern: 'Invalid format',
  phone: 'Enter a valid phone number with country code (e.g. +44…)',
  /** Set by `applyServerValidationErrors` from Laravel 422 payloads. */
  server: (err) => (typeof err === 'string' && err.trim() ? err : 'Invalid value'),
};

export function validationMessageFor(errors: Record<string, unknown> | null | undefined): string | null {
  if (!errors) {
    return null;
  }
  for (const key of Object.keys(errors)) {
    const template = VALIDATION_MESSAGES[key];
    if (!template) {
      continue;
    }
    return typeof template === 'function' ? template(errors[key]) : template;
  }
  return 'Invalid value';
}
