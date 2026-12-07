import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';

export interface EnumOption {
  value: string;
  label: string;
}

export type EnumsMap = Record<string, EnumOption[]>;

@Injectable({ providedIn: 'root' })
export class EnumsService {
  private readonly http = inject(HttpClient);
  private readonly url = 'v1/admin/enums';

  /** In-flight / completed request — prevents concurrent double-fetch before cache fills. */
  private enumsRequest$: Observable<EnumsMap> | null = null;

  /**
   * Fetch all enums once and share the result. Concurrent callers share one HTTP request.
   */
  public getEnums(): Observable<EnumsMap> {
    if (!this.enumsRequest$) {
      this.enumsRequest$ = this.http.get<{ data: EnumsMap }>(this.url).pipe(
        map((res) => res.data ?? {}),
        shareReplay({ bufferSize: 1, refCount: false })
      );
    }
    return this.enumsRequest$;
  }

  /**
   * Get options for a category (e.g. 'user_type', 'user_status'). Uses cached enums when available.
   */
  public getOptions(category: string): Observable<EnumOption[]> {
    return this.getEnums().pipe(map((data) => data[category] ?? []));
  }

  /**
   * Clear cache (e.g. after logout) so next request refetches.
   */
  public clearCache(): void {
    this.enumsRequest$ = null;
  }
}
