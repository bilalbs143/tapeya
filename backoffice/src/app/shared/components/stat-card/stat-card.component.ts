import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TablerIconsModule } from 'angular-tabler-icons';

import { LoaderComponent } from '../loader/loader.component';

export type StatCardTone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'muted';

/**
 * KPI tile used by every dashboard and detail overview.
 *
 * Reading order is label → value → caption (what it is, how many, context),
 * with the icon as a quiet tone marker — not the other way round.
 *
 * - Standalone on the page canvas: default (card chrome).
 * - Inside a detail card: `flush` inside `.app-stat-strip` (hairline dividers,
 *   no card-in-card).
 * - `link` turns the tile into a router link with hover affordance.
 * - Optional trend visual (sparkline, mini bar): project it with the
 *   `statVisual` attribute; it is pinned to the tile's bottom edge so tiles in
 *   one row keep their values aligned whether or not they carry a visual.
 *
 * <app-stat-card label="Matches" [value]="40" caption="13 completed" icon="calendar-event" />
 */
@Component({
  selector: 'app-stat-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TablerIconsModule, LoaderComponent, RouterLink, NgTemplateOutlet],
  host: { class: 'block h-full' },
  template: `
    @if (link()) {
      <a
        class="stat-card stat-card--link"
        [class.stat-card--flush]="flush()"
        [routerLink]="link()"
        [attr.aria-label]="label() + ': ' + (value() ?? '—')"
      >
        <ng-container [ngTemplateOutlet]="body" />
      </a>
    } @else {
      <section class="stat-card" [class.stat-card--flush]="flush()" role="region" [attr.aria-label]="label()">
        <ng-container [ngTemplateOutlet]="body" />
      </section>
    }

    <ng-template #body>
      <div class="stat-card__top">
        <span class="stat-card__label">{{ label() }}</span>
        @if (icon()) {
          <span class="app-icon-badge stat-card__icon" [class]="'app-icon-badge--' + tone()" aria-hidden="true">
            <i-tabler [name]="icon()" />
          </span>
        }
      </div>
      @if (loading()) {
        <div class="stat-card__value">
          <app-loader [label]="'Loading ' + label()" />
        </div>
      } @else {
        <p class="stat-card__value" [class.stat-card__value--text]="textValue()">
          {{ value() ?? '—' }}
        </p>
      }
      @if (caption()) {
        <span class="stat-card__caption">
          {{ caption() }}
          @if (link()) {
            <i-tabler name="arrow-right" class="stat-card__arrow" aria-hidden="true" />
          }
        </span>
      }
      <div class="stat-card__visual">
        <ng-content select="[statVisual]" />
      </div>
    </ng-template>
  `,
  styles: `
    .stat-card {
      display: flex;
      flex-direction: column;
      height: 100%;
      padding: var(--sp-5) var(--sp-6);
      background: var(--n-00);
      border: 1px solid var(--n-20);
      border-radius: var(--r-lg);
      box-shadow: var(--e-card);
      box-sizing: border-box;
      color: inherit;
      text-decoration: none;
      transition:
        box-shadow var(--d-fast) var(--ease-out),
        border-color var(--d-fast) var(--ease-out),
        background-color var(--d-fast) var(--ease-out);
    }

    .stat-card--flush {
      border: 0;
      border-radius: 0;
      box-shadow: none;
    }

    .stat-card--link:hover {
      color: inherit;
      border-color: var(--n-30);
      box-shadow: var(--e-card-hover);
    }

    .stat-card--flush.stat-card--link:hover {
      box-shadow: none;
      background: var(--n-05);
    }

    .stat-card--link:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }

    .stat-card__top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-4);
      min-height: 26px;
    }

    .stat-card__label {
      font-size: var(--fs-meta);
      font-weight: 500;
      line-height: var(--lh-meta);
      color: var(--n-70);
    }

    .stat-card__icon {
      width: 26px;
      height: 26px;
    }

    .stat-card__icon i-tabler {
      width: 15px;
      height: 15px;
    }

    .stat-card__value {
      display: flex;
      align-items: center;
      min-height: calc(var(--fs-kpi) * var(--lh-kpi));
      margin: var(--sp-3) 0 0;
      font-size: var(--fs-kpi);
      font-weight: 600;
      line-height: var(--lh-kpi);
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--n-90);
    }

    /* Word values (provider, action) — section size, not a KPI numeral. */
    .stat-card__value--text {
      font-size: 16px;
      letter-spacing: -0.01em;
    }

    .stat-card__caption {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-2);
      margin-top: var(--sp-2);
      font-size: var(--fs-meta);
      line-height: var(--lh-meta);
      color: var(--n-60);
    }

    .stat-card__visual {
      margin-top: auto;
    }

    .stat-card__visual:not(:empty) {
      padding-top: var(--sp-4);
      /* Bleed the trend line to the tile's side edges. */
      margin-inline: calc(var(--sp-6) * -1);
      margin-bottom: calc(var(--sp-5) * -1);
    }

    .stat-card__arrow {
      width: 12px;
      height: 12px;
      opacity: 0;
      transform: translateX(-2px);
      transition:
        opacity var(--d-fast) var(--ease-out),
        transform var(--d-fast) var(--ease-out);
    }

    .stat-card--link:hover .stat-card__arrow {
      opacity: 1;
      transform: none;
    }
  `,
})
export class StatCardComponent {
  public readonly label = input.required<string>();
  public readonly value = input<string | number | null | undefined>(null);
  public readonly caption = input<string | null>(null);
  public readonly icon = input<string>('');
  public readonly tone = input<StatCardTone>('muted');
  public readonly loading = input(false);
  /** Router link — makes the whole tile clickable. */
  public readonly link = input<string | unknown[] | null>(null);
  /** No card chrome — for KPI strips inside an existing card. */
  public readonly flush = input(false, { transform: booleanAttribute });
  /** Value is a word, not a number — renders at section size. */
  public readonly textValue = input(false, { transform: booleanAttribute });
}
