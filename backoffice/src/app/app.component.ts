import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { Toast } from 'primeng/toast';

import { pauseDocumentTransitions, resumeDocumentTransitions } from './shared/functions/theme-swap.function';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Toast],
  templateUrl: './app.component.html',
})
export class AppComponent {
  public title = 'Tapeya | Backoffice';

  private readonly router = inject(Router);

  constructor() {
    // Suppress transition flashes while route chrome / PrimeNG styles settle.
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        pauseDocumentTransitions();
        return;
      }
      if (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError) {
        resumeDocumentTransitions();
      }
    });
  }
}
