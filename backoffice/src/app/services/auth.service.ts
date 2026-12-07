import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, Injector, Signal, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';

import type { AuthUser, LoginSuccessResponse } from '../models/auth.models';
import { isAuthenticationPath, safeReturnUrl } from '../utils/return-url.util';

import { BackofficeReverbService } from './backoffice-reverb.service';
import { EnumsService } from './enums.service';

const TOKEN_STORAGE_KEY = 'tapeya_backoffice_token';
const USER_STORAGE_KEY = 'tapeya_backoffice_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly enumsService = inject(EnumsService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  private readonly tokenSignal = signal<string | null>(this.readTokenFromStorage());
  private readonly userSignal = signal<AuthUser | null>(this.readUserFromStorage());

  public readonly isAuthenticated: Signal<boolean> = computed(() => !!this.tokenSignal());
  public readonly currentUser: Signal<AuthUser | null> = computed(() => this.userSignal());

  public login(
    credentials: { email: string; password: string },
    options?: { remember?: boolean }
  ): Observable<LoginSuccessResponse> {
    const remember = options?.remember ?? true;
    return this.http.post<LoginSuccessResponse>('v1/admin/login', credentials).pipe(
      tap((response) => {
        const token = response.data?.auth?.access_token;
        const user = response.data?.user;
        if (token && user) {
          this.setSession(token, user, remember);
        }
      })
    );
  }

  /**
   * Clears the session immediately, disconnects realtime, fires a best-effort revoke,
   * and navigates to login. Used by both Sign Out buttons and the 401 interceptor.
   */
  public logout(options?: { returnUrl?: string | null }): void {
    const token = this.getAccessToken();

    try {
      this.injector.get(BackofficeReverbService).disconnect();
    } catch {
      // Reverb may not be constructible in some test harnesses.
    }

    this.clearSession();

    if (token) {
      this.http
        .post(
          'v1/admin/logout',
          {},
          {
            headers: new HttpHeaders({ Authorization: `Bearer ${token}` }),
          }
        )
        .subscribe({ error: () => undefined });
    }

    const returnUrl = options?.returnUrl;
    if (returnUrl && !isAuthenticationPath(returnUrl)) {
      void this.router.navigate(['/authentication/login'], {
        queryParams: { returnUrl: safeReturnUrl(returnUrl) },
        replaceUrl: true,
      });
      return;
    }

    void this.router.navigate(['/authentication/login'], { replaceUrl: true });
  }

  public getAccessToken(): string | null {
    return this.tokenSignal();
  }

  private setSession(token: string, user: AuthUser, remember = true): void {
    this.tokenSignal.set(token);
    this.userSignal.set(user);

    this.clearStorageKeys();
    const store = remember ? localStorage : sessionStorage;
    store.setItem(TOKEN_STORAGE_KEY, token);
    store.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  }

  private clearSession(): void {
    this.tokenSignal.set(null);
    this.userSignal.set(null);
    this.enumsService.clearCache();
    this.clearStorageKeys();
  }

  private clearStorageKeys(): void {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
  }

  private readTokenFromStorage(): string | null {
    return localStorage.getItem(TOKEN_STORAGE_KEY) ?? sessionStorage.getItem(TOKEN_STORAGE_KEY);
  }

  private readUserFromStorage(): AuthUser | null {
    const raw = localStorage.getItem(USER_STORAGE_KEY) ?? sessionStorage.getItem(USER_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    try {
      return JSON.parse(raw) as AuthUser;
    } catch {
      return null;
    }
  }
}
