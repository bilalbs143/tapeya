import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import type { MainDashboardResponse } from 'src/app/models/main-dashboard.models';

@Injectable({ providedIn: 'root' })
export class MainDashboardService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = 'v1/admin';

  public getStats(): Observable<MainDashboardResponse> {
    return this.http.get<MainDashboardResponse>(`${this.baseUrl}/dashboard-stats`);
  }
}
