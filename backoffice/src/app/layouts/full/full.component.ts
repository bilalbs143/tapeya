import { BreakpointObserver } from '@angular/cdk/layout';
import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, ViewChild, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import { NgScrollbarModule } from 'ngx-scrollbar';
import { Button } from 'primeng/button';
import { filter } from 'rxjs/operators';

import { AuthService } from 'src/app/services/auth.service';
import { CoreService } from 'src/app/services/core.service';
import { PrimengStylePreloadComponent } from 'src/app/shared/components/primeng-style-preload/primeng-style-preload.component';
import { authUserDisplayName, authUserDisplayRole } from 'src/app/shared/functions/auth-user-display';
import { applyDocumentTheme } from 'src/app/shared/functions/theme-swap.function';

import { filterNavItems, navItemsHaveLinks } from './shared/nav/filter-nav-items';
import type { NavItem } from './shared/nav/nav-item.model';
import { getVisibleNavItems } from './shared/nav/sidebar-data';
import { HeaderComponent } from './vertical/header/header.component';
import { AppNavItemComponent } from './vertical/sidebar/nav-item/nav-item.component';
import { SidebarComponent } from './vertical/sidebar/sidebar.component';

/** Narrow viewport — overlay sidenav (hamburger). */
const OVERLAY_VIEW = 'screen and (max-width: 1023px)';
/** Tablet band — auto-collapse sidebar to mini rail. */
const TABLET_VIEW = 'screen and (min-width: 1024px) and (max-width: 1279px)';

@Component({
  selector: 'app-full',
  imports: [
    RouterModule,
    AppNavItemComponent,
    CommonModule,
    SidebarComponent,
    NgScrollbarModule,
    TablerIconsModule,
    Button,
    HeaderComponent,
    PrimengStylePreloadComponent,
  ],
  templateUrl: './full.component.html',
  encapsulation: ViewEncapsulation.None,
})
export class FullComponent {
  private readonly settings = inject(CoreService);
  private readonly router = inject(Router);
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly auth = inject(AuthService);

  public readonly navSearchQuery = signal('');

  public readonly visibleNavItems = computed(() =>
    filterNavItems(getVisibleNavItems(this.auth.currentUser()), this.navSearchQuery())
  );

  public readonly navSearchActive = computed(() => this.navSearchQuery().trim().length > 0);

  public readonly navSearchHasResults = computed(() => navItemsHaveLinks(this.visibleNavItems()));

  public onNavSearchChange(query: string): void {
    this.navSearchQuery.set(query);
  }

  public trackNavItem(index: number, item: NavItem): string {
    return item.navCap ?? item.route ?? item.displayName ?? String(index);
  }

  public readonly sidebarUserName = computed(() => authUserDisplayName(this.auth.currentUser()));

  public readonly sidebarUserRole = computed(() => authUserDisplayRole(this.auth.currentUser()));

  public readonly sidebarUserInitials = computed(() => {
    const name = this.sidebarUserName().trim();
    if (!name) return '?';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  });

  @ViewChild('content', { static: true }) public content!: ElementRef<HTMLElement>;
  @ViewChild('sidebarAside') private sidebarAside?: ElementRef<HTMLElement>;

  /** Current options from the service (persisted in localStorage). */
  public readonly options = this.settings.options;

  private overlayScrollY = 0;
  private hasObservedLayout = false;
  private lastPath = '';
  private mobileNavTrigger: HTMLElement | null = null;
  public isOver = false;

  constructor() {
    this.breakpointObserver
      .observe([OVERLAY_VIEW, TABLET_VIEW])
      .pipe(takeUntilDestroyed())
      .subscribe((state) => {
        const overlay = state.breakpoints[OVERLAY_VIEW];
        const patch: Partial<{ sidenavOpened: boolean; sidenavCollapsed: boolean }> = {};

        if (!this.hasObservedLayout || overlay !== this.isOver) {
          patch.sidenavOpened = !overlay;
        }
        this.hasObservedLayout = true;
        this.isOver = overlay;

        const current = this.options();
        if (!current.sidenavCollapsed) {
          patch.sidenavCollapsed = state.breakpoints[TABLET_VIEW];
        }

        if (Object.keys(patch).length > 0) {
          this.settings.setOptions(patch);
        }
        this.syncOverlayScrollLock(this.isOver && this.options().sidenavOpened);
      });

    applyDocumentTheme(this.options().theme);

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((event) => {
        const pathOnly = event.urlAfterRedirects.split('?')[0].split('#')[0];
        if (pathOnly !== this.lastPath) {
          this.content.nativeElement.scrollTo({ top: 0 });
          this.lastPath = pathOnly;
        }
        if (this.isOver) {
          this.closeMobileNav();
        }
      });
  }

  public toggleCollapsed(): void {
    this.settings.setOptions({ sidenavCollapsed: !this.options().sidenavCollapsed });
  }

  public toggleMobileNav(): void {
    this.onSidenavOpenedChange(!this.options().sidenavOpened);
  }

  public closeMobileNav(): void {
    if (this.isOver && this.options().sidenavOpened) {
      this.onSidenavOpenedChange(false);
    }
  }

  public onSidenavOpenedChange(isOpened: boolean): void {
    if (this.isOver) {
      if (isOpened && !this.options().sidenavOpened) {
        this.mobileNavTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }
    }

    this.settings.setOptions({ sidenavOpened: isOpened });
    this.syncOverlayScrollLock(this.isOver && isOpened);

    if (this.isOver) {
      if (isOpened) {
        queueMicrotask(() => this.focusFirstInSidebar());
      } else {
        this.mobileNavTrigger?.focus();
        this.mobileNavTrigger = null;
      }
    }
  }

  public logout(): void {
    this.auth.logout();
  }

  @HostListener('document:keydown.escape')
  public onEscape(): void {
    if (this.isOver && this.options().sidenavOpened) {
      this.closeMobileNav();
    }
  }

  private focusFirstInSidebar(): void {
    const root = this.sidebarAside?.nativeElement;
    if (!root) return;
    const focusable = root.querySelector<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    focusable?.focus();
  }

  private syncOverlayScrollLock(locked: boolean): void {
    const root = document.documentElement;
    if (locked === root.classList.contains('sidebar-overlay-open')) return;

    if (locked) {
      this.overlayScrollY = window.scrollY;
      root.classList.add('sidebar-overlay-open');
      document.body.style.top = `-${this.overlayScrollY}px`;
      return;
    }

    root.classList.remove('sidebar-overlay-open');
    document.body.style.top = '';
    window.scrollTo(0, this.overlayScrollY);
  }
}
