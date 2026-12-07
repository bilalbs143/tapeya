import { bootstrapApplication } from '@angular/platform-browser';

import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { applyChartTheme } from './app/shared/config/chart-theme';

applyChartTheme();

bootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));
