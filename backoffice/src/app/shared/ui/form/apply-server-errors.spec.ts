import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup } from '@angular/forms';

import { applyServerValidationErrors } from './apply-server-errors';

describe('applyServerValidationErrors', () => {
  it('maps 422 field arrays onto matching controls', () => {
    const form = new FormGroup({
      slug: new FormControl(''),
      name: new FormControl(''),
    });
    const err = new HttpErrorResponse({
      status: 422,
      error: { errors: { slug: ['The slug has already been taken.'], unknown: ['x'] } },
    });

    expect(applyServerValidationErrors(form, err)).toBeTrue();
    expect(form.controls.slug.errors).toEqual({ server: 'The slug has already been taken.' });
    expect(form.controls.slug.touched).toBeTrue();
    expect(form.controls.name.errors).toBeNull();
  });

  it('returns false for non-422 errors', () => {
    const form = new FormGroup({ slug: new FormControl('') });
    const err = new HttpErrorResponse({ status: 500, error: { message: 'nope' } });
    expect(applyServerValidationErrors(form, err)).toBeFalse();
  });
});
