import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';

import { UiButtonComponent } from 'src/app/shared/components/ui-button/ui-button.component';

export interface PageHeaderBreadcrumb {
  title: string;
  url?: string;
}

@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [TablerIconsModule, RouterLink, UiButtonComponent],
  templateUrl: './page-header.component.html',
  styleUrl: './page-header.component.scss',
})
export class PageHeaderComponent {
  private readonly route = inject(ActivatedRoute);

  @Input() public title = '';
  @Input() public subtitle = '';
  /** Keep subtitle visible below 768px (hidden by default to save vertical space). */
  @Input() public subtitleOnMobile = false;
  @Input() public badge: number | null = null;
  @Input() public breadcrumbs: PageHeaderBreadcrumb[] = [];
  /**
   * Detail pages: replaces the last crumb's title (e.g. the route's generic
   * "Detail") with the record's name.
   */
  @Input() public currentCrumb = '';
  @Input() public showBreadcrumbs = true;
  @Input() public showFiltersToggle = true;
  @Input() public filtersOpen = false;
  /**
   * Hides the title/subtitle/badge row, leaving breadcrumbs + pageActions.
   * For detail shells that already show a richer hero title.
   */
  @Input() public showTitle = true;

  @Output() public readonly filtersToggled = new EventEmitter<void>();

  public get resolvedBreadcrumbs(): PageHeaderBreadcrumb[] {
    const crumbs =
      this.breadcrumbs.length > 0
        ? this.breadcrumbs
        : ((this.route.snapshot.data['urls'] as PageHeaderBreadcrumb[] | undefined) ?? []);
    const current = this.currentCrumb.trim();
    if (!current || crumbs.length === 0) return crumbs;
    return [...crumbs.slice(0, -1), { ...crumbs[crumbs.length - 1], title: current }];
  }
}
