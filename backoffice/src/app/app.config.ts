import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, importProvidersFrom, provideZoneChangeDetection } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { TitleStrategy, provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import { NgScrollbarModule } from 'ngx-scrollbar';
import { MessageService as PrimeToastService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DialogService } from 'primeng/dynamicdialog';

import { environment } from '../environments/environment';

import { routes } from './app.routes';
import { TABLER_ICONS_PICK } from './icon/tabler-icons.pick';
import { apiPrefixInterceptor } from './interceptors/api-prefix.interceptor';
import { authTokenInterceptor } from './interceptors/auth-token.interceptor';
import { errorInterceptor } from './interceptors/error.interceptor';
import { TapeyaTitleStrategy } from './shared/routing/tapeya-title.strategy';
import { TapeyaPreset } from './shared/ui/theme/tapeya.preset';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAnimationsAsync(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withInMemoryScrolling({
        scrollPositionRestoration: 'enabled',
        anchorScrolling: 'enabled',
      }),
      withComponentInputBinding()
    ),
    { provide: TitleStrategy, useClass: TapeyaTitleStrategy },
    provideHttpClient(withInterceptors([apiPrefixInterceptor, authTokenInterceptor, errorInterceptor])),
    providePrimeNG({
      // Community or commercial key — see environment.primeUiLicense.
      license: environment.primeUiLicense,
      // Dialog content scrolls; append overlays to body so selects/datepickers aren't clipped.
      overlayAppendTo: 'body',
      theme: {
        preset: TapeyaPreset,
        options: {
          // Matches applyDocumentTheme() / html.dark-theme
          darkModeSelector: '.dark-theme',
          cssLayer: {
            name: 'primeng',
            order: 'theme, base, primeng, components, utilities',
          },
        },
      },
    }),
    PrimeToastService,
    DialogService,
    importProvidersFrom(FormsModule, ReactiveFormsModule, TablerIconsModule.pick(TABLER_ICONS_PICK), NgScrollbarModule),
  ],
};
