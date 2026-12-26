import type { Signal } from '@angular/core';

import type { AwardShowStatus } from 'src/app/services/award-show.service';

/** A tab button shown in the show's page header, like other detail pages' tab actions. */
export interface AwardShowTabAction {
  label: string;
  run: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  loading?: boolean;
}

/**
 * Implemented by tabs with actions. The shell reads them from the routed component, so it doesn't
 * import the (lazy) tab classes.
 */
export interface HasAwardShowTabActions {
  readonly headerActions: Signal<AwardShowTabAction[]>;
  /** A status change this tab performs itself, so the header doesn't offer it twice. */
  readonly replacesTransition?: AwardShowStatus;
}

export function hasAwardShowTabActions(component: unknown): component is HasAwardShowTabActions {
  return typeof component === 'object' && component !== null && 'headerActions' in component;
}
