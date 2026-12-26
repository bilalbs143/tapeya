import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';

import { applyServerValidationErrors } from './apply-server-errors';
import { FormFieldComponent } from './form-field.component';

@Component({
  selector: 'app-form-field-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormFieldComponent],
  template: `<form [formGroup]="form()">
    <app-form-field label="Title"><input formControlName="title" /></app-form-field>
  </form>`,
})
class HostComponent {
  public readonly form = signal(new FormGroup({ title: new FormControl('Taken') }));
}

const refuseTitle = (form: FormGroup) =>
  applyServerValidationErrors(form, new HttpErrorResponse({ status: 422, error: { errors: { title: ['Title is taken.'] } } }));

describe('FormFieldComponent', () => {
  function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const text = () => {
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).textContent;
    };
    return { host: fixture.componentInstance, text };
  }

  it('shows what the server refused, and clears it on the next edit', () => {
    const { host, text } = setup();
    refuseTitle(host.form());
    expect(text()).toContain('Title is taken.');

    host.form().controls.title.setValue('Free');
    expect(text()).not.toContain('Title is taken.');
  });

  it('still shows it after the page rebuilt its form, as the award Overview does on save', () => {
    const { host, text } = setup();
    host.form.set(new FormGroup({ title: new FormControl('Saved') }));
    expect(text()).not.toContain('Title is taken.');

    refuseTitle(host.form());
    expect(text()).toContain('Title is taken.');
  });
});
