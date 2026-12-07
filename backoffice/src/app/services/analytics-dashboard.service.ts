import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import type { AnalyticsDashboardResponse } from 'src/app/models/analytics-dashboard.models';

@Injectable({ providedIn: 'root' })
export class AnalyticsDashboardService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = 'v1/admin';

  public getStats(): Observable<AnalyticsDashboardResponse> {
    return this.http.get<AnalyticsDashboardResponse>(`${this.baseUrl}/analytics-dashboard-stats`);
  }
}
