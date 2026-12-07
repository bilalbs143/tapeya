import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostListener,
  OnInit,
  Signal,
  computed,
  inject,
  Input,
  Output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterModule } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';
import { NgScrollbarModule } from 'ngx-scrollbar';
import { Button } from 'primeng/button';

import { AppSettings } from 'src/app/config';
import type { AuthUser } from 'src/app/models/auth.models';
import { AuthService } from 'src/app/services/auth.service';
import { BackofficeReverbService } from 'src/app/services/backoffice-reverb.service';
import { CoreService } from 'src/app/services/core.service';
import type { Notification } from 'src/app/services/notifications.service';
import { NotificationsService } from 'src/app/services/notifications.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { HEADER_NOTIFICATION_PREVIEW_PER_PAGE } from 'src/app/shared/config/paginator.config';
import { adminNotificationTypeLabel, AdminNotificationType } from 'src/app/shared/constants/notification.constants';
import { authUserDisplayName, authUserDisplayRole, isAdmin as authUserIsAdmin } from 'src/app/shared/functions/auth-user-display';
import { applyDocumentTheme } from 'src/app/shared/functions/theme-swap.function';

type HeaderPanel = 'notifications' | 'profile' | null;

@Component({
  selector: 'app-header',
  imports: [RouterModule, NgScrollbarModule, TablerIconsModule, Button, CommonSharedModule],
  templateUrl: './header.component.html',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderComponent implements OnInit {
  @Input() public showToggle = true;
  @Output() public readonly toggleMobileNav = new EventEmitter<void>();
  @Output() public readonly toggleCollapsed = new EventEmitter<void>();

  private readonly settings = inject(CoreService);
  private readonly auth = inject(AuthService);
  private readonly notificationsService = inject(NotificationsService);
  private readonly reverb = inject(BackofficeReverbService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject(ElementRef<HTMLElement>);

  constructor() {
    this.notificationsService.adminInboxBroadcast$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (!authUserIsAdmin(this.auth.currentUser())) {
        return;
      }
      this.loadNotifications();
    });
  }

  public readonly AdminNotificationType = AdminNotificationType;
  /** Signals so HTTP completions refresh OnPush / coalesced CD (plain fields were stuck on the spinner). */
  public readonly apiNotifications = signal<Notification[]>([]);
  public readonly notificationsUnreadCount = signal(0);
  public readonly notificationsLoading = signal(false);
  public readonly openPanel = signal<HeaderPanel>(null);

  public get options(): AppSettings {
    return this.settings.getOptions();
  }

  public readonly currentUser: Signal<AuthUser | null> = computed(() => this.auth.currentUser());

  public readonly profileMenuUserName = computed(() => authUserDisplayName(this.currentUser()));

  public readonly profileMenuUserRole = computed(() => authUserDisplayRole(this.currentUser()));

  public readonly isAdmin = computed(() => authUserIsAdmin(this.currentUser()));

  public setlightDark(theme: 'light' | 'dark'): void {
    this.settings.setOptions({ theme });
    applyDocumentTheme(theme);
  }

  public logout(): void {
    this.closePanels();
    this.auth.logout();
  }

  public ngOnInit(): void {
    if (authUserIsAdmin(this.auth.currentUser())) {
      this.loadNotifications();
    }
    this.reverb.connect();
  }

  public togglePanel(panel: Exclude<HeaderPanel, null>): void {
    const next = this.openPanel() === panel ? null : panel;
    this.openPanel.set(next);
    if (next === 'notifications') {
      this.loadNotifications();
    }
  }

  public closePanels(): void {
    this.openPanel.set(null);
  }

  @HostListener('document:keydown.escape')
  public onEscape(): void {
    this.closePanels();
  }

  @HostListener('document:click', ['$event'])
  public onDocumentClick(event: MouseEvent): void {
    if (!this.openPanel()) return;
    const target = event.target as Node | null;
    if (target && !this.host.nativeElement.contains(target)) {
      this.closePanels();
    }
  }

  public loadNotifications(): void {
    if (!authUserIsAdmin(this.auth.currentUser())) {
      return;
    }
    this.notificationsLoading.set(true);
    this.notificationsService.getList({ page: 1, per_page: HEADER_NOTIFICATION_PREVIEW_PER_PAGE }).subscribe({
      next: (res) => {
        this.apiNotifications.set(res?.data ?? []);
        this.notificationsUnreadCount.set(res?.meta?.unread_count ?? 0);
        this.notificationsLoading.set(false);
      },
      error: () => {
        this.notificationsLoading.set(false);
      },
    });
  }

  public notificationTypeLabel(type: string | null): string {
    if (!type) return 'Notification';
    return adminNotificationTypeLabel(type) || 'Notification';
  }

  public notificationIcon(type: string | null): string {
    if (type === AdminNotificationType.ORDER_PLACED) return 'shopping-cart';
    if (type === AdminNotificationType.VENDOR_APPLICATION_SUBMITTED) return 'building-store';
    if (type === AdminNotificationType.BROADCAST_CONCURRENCY_HIGH) return 'broadcast';
    if (type === AdminNotificationType.YOUTUBE_QUOTA_HIGH) return 'gauge';
    if (type === AdminNotificationType.SUPPORT_MESSAGE_SUBMITTED) return 'headset';
    return 'user';
  }
}
