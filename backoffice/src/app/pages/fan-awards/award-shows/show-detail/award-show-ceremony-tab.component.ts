import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { type AwardCategory, AwardShowService } from 'src/app/services/award-show.service';
import { CommonSharedModule } from 'src/app/shared/common.module';

import { AwardShowDetailStateService } from './award-show-detail-state.service';
import type { AwardShowTabAction, HasAwardShowTabActions } from './award-show-tab-action';

@Component({
  selector: 'app-award-show-ceremony-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, CommonSharedModule],
  templateUrl: './award-show-ceremony-tab.component.html',
})
export class AwardShowCeremonyTabComponent implements HasAwardShowTabActions {
  private readonly showService = inject(AwardShowService);
  private readonly state = inject(AwardShowDetailStateService);

  public readonly show = this.state.show;
  public readonly isBusy = this.state.isBusy;

  /** First unrevealed category in show order — what "Reveal Next" will open (same order as the API). */
  public readonly nextCategory = computed<AwardCategory | null>(
    () => this.show()?.categories.find((c) => !c.revealed_at) ?? null
  );

  public readonly canReveal = computed(() => {
    const show = this.show();
    return !!show && show.status === 'announced' && show.ceremony_enabled && this.nextCategory() !== null;
  });

  // Offered only while there is something to reveal; the intro text says why otherwise.
  public readonly headerActions = computed<AwardShowTabAction[]>(() =>
    this.canReveal() ? [{ label: 'Reveal Next', loading: this.isBusy(), run: () => this.revealNext() }] : []
  );

  public winnerNames(category: AwardCategory): string {
    return category.nominees
      .filter((n) => n.is_winner)
      .map((n) => n.display_name)
      .join(', ');
  }

  public revealNext(): void {
    const show = this.show();
    const next = this.nextCategory();
    if (!show || !next || !this.canReveal()) return;
    this.state.confirmRun(
      'Reveal Next Category?',
      `Reveal the winner of "${next.title}" to everyone watching the show live?`,
      { acceptText: 'Reveal', widthSize: 'sm' },
      () => this.showService.revealNext(show.id)
    );
  }
}
