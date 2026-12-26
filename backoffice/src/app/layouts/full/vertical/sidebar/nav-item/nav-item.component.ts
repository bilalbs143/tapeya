import { animate, state, style, transition, trigger } from '@angular/animations';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, HostBinding, Input, Output, computed, inject, signal } from '@angular/core';
import { type IsActiveMatchOptions, Router, RouterModule } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';

import { NavService } from '../../../../../services/nav.service';
import { NavItem } from '../../../shared/nav/nav-item.model';

const EXACT_MATCH: IsActiveMatchOptions = {
  paths: 'exact',
  queryParams: 'ignored',
  fragment: 'ignored',
  matrixParams: 'ignored',
};
const SUBROUTE_MATCH: IsActiveMatchOptions = { ...EXACT_MATCH, paths: 'subset' };

@Component({
  selector: 'app-nav-item',
  imports: [TablerIconsModule, CommonModule, RouterModule],
  templateUrl: './nav-item.component.html',
  animations: [
    trigger('indicatorRotate', [
      state('collapsed', style({ transform: 'rotate(0deg)' })),
      state('expanded', style({ transform: 'rotate(90deg)' })),
      transition('expanded <=> collapsed', animate('160ms cubic-bezier(0.16, 1, 0.3, 1)')),
    ]),
  ],
})
export class AppNavItemComponent {
  @Output() public readonly toggleMobileLink = new EventEmitter<void>();
  @Output() public readonly notify = new EventEmitter<boolean>();

  private readonly itemSignal = signal<NavItem | null>(null);
  private readonly forceExpandedSignal = signal(false);
  private readonly expandedSignal = signal(false);

  public disabled = false;
  public twoLines = false;

  @HostBinding('attr.aria-expanded')
  public get ariaExpanded(): boolean | null {
    return this.itemSignal()?.children?.length ? this.expandedSignal() : null;
  }

  @Input({ required: true })
  public set item(value: NavItem) {
    this.itemSignal.set(value);
  }
  public get item(): NavItem {
    return this.itemSignal()!;
  }

  @Input()
  public set forceExpanded(value: boolean) {
    this.forceExpandedSignal.set(!!value);
  }
  public get forceExpanded(): boolean {
    return this.forceExpandedSignal();
  }

  @Input() public depth = 0;

  public matchOptions(item: NavItem): IsActiveMatchOptions {
    return item.matchSubroutes ? SUBROUTE_MATCH : EXACT_MATCH;
  }

  public readonly navService = inject(NavService);
  public readonly router = inject(Router);

  /** Parent has an active descendant. */
  public readonly hasActiveChild = computed(() => {
    const item = this.itemSignal();
    const url = this.navService.currentUrl();
    if (!item?.children?.length) return false;
    return itemHasActiveChild(item, url);
  });

  public readonly expanded = computed(() => {
    if (this.forceExpandedSignal() && this.itemSignal()?.children?.length) {
      return true;
    }
    if (this.hasActiveChild()) {
      return true;
    }
    return this.expandedSignal();
  });

  public onItemSelected(item: NavItem): void {
    if (item.children?.length) {
      // Manual toggle only when not forced open by search / active child.
      if (this.forceExpandedSignal() || this.hasActiveChild()) {
        return;
      }
      this.expandedSignal.update((open) => !open);
      return;
    }

    if (item.route) {
      void this.router.navigateByUrl(item.route);
    }

    window.scroll({ top: 0, left: 0, behavior: 'smooth' });

    if (window.innerWidth < 1024) {
      this.notify.emit();
    }
  }

  public onLeafNavigated(): void {
    window.scroll({ top: 0, left: 0, behavior: 'smooth' });
    if (window.innerWidth < 1024) {
      this.notify.emit();
    }
  }
}

function pathMatches(url: string, route: string, exact: boolean): boolean {
  const path = url.split('?')[0].split('#')[0];
  if (exact) {
    return path === route || path === `${route}/`;
  }
  return path === route || path.startsWith(`${route}/`);
}

function itemHasActiveChild(item: NavItem, url: string): boolean {
  if (!item.children?.length) return false;
  return item.children.some((child) => {
    if (child.route && pathMatches(url, child.route, !child.matchSubroutes)) return true;
    return itemHasActiveChild(child, url);
  });
}
