import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { InputText } from 'primeng/inputtext';
import { ToggleSwitch } from 'primeng/toggleswitch';

import { BrandingComponent } from '../../../layouts/full/vertical/sidebar/branding.component';

import { AuthService } from 'src/app/services/auth.service';
import { CoreService } from 'src/app/services/core.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';
import { safeReturnUrl } from 'src/app/utils/return-url.util';

@Component({
  selector: 'app-login',
  imports: [
    RouterModule,
    ReactiveFormsModule,
    BrandingComponent,
    CommonSharedModule,
    FormFieldComponent,
    InputText,
    ToggleSwitch,
  ],
  templateUrl: './login.component.html',
})
export class AppLoginComponent {
  private readonly settings = inject(CoreService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly messages = inject(MessageService);

  public options = this.settings.getOptions();

  public form = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required]),
    remember: new FormControl(true),
  });

  public readonly loading = signal(false);
  public submitted = false;

  public submit() {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);

    const { email, password, remember } = this.form.getRawValue();

    this.auth
      .login(
        {
          email: email ?? '',
          password: password ?? '',
        },
        { remember: remember ?? true }
      )
      .subscribe({
        next: () => {
          this.loading.set(false);
          const returnUrl = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
          void this.router.navigateByUrl(returnUrl);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.messages.httpError(error, 'Invalid credentials. Please try again.');
        },
      });
  }
}
