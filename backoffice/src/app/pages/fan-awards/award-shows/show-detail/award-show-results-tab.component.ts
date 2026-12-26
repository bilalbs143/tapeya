import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { MultiSelect } from 'primeng/multiselect';
import { TableModule } from 'primeng/table';
import { Subscription, finalize } from 'rxjs';

import {
  AWARD_DECISION_MODE_LABELS,
  type AwardTallies,
  type AwardTallyCategory,
  AwardShowService,
  type AwardWinnersPayload,
  toastAwardError,
} from 'src/app/services/award-show.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EmptyDataMessageComponent } from 'src/app/shared/components/empty-data-message/empty-data-message.component';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';

import { AwardShowDetailStateService } from './award-show-detail-state.service';
import type { AwardShowTabAction, HasAwardShowTabActions } from './award-show-tab-action';

@Component({
  selector: 'app-award-show-results-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TablerIconsModule, MultiSelect, TableModule, CommonSharedModule, EmptyDataMessageComponent],
  templateUrl: './award-show-results-tab.component.html',
})
export class AwardShowResultsTabComponent implements HasAwardShowTabActions {
  private readonly showService = inject(AwardShowService);
  private readonly messageService = inject(MessageService);
  private readonly state = inject(AwardShowDetailStateService);
  private readonly destroyRef = inject(DestroyRef);
  /** Refresh drops the previous in-flight tallies request. */
  private talliesSub?: Subscription;

  public readonly show = this.state.show;
  public readonly isBusy = this.state.isBusy;
  public readonly tallies = signal<AwardTallies | null>(null);
  public readonly isLoading = signal(false);
  public readonly emptyCell = EMPTY_CELL;
  public readonly modeLabels = AWARD_DECISION_MODE_LABELS;

  /** category id → picked nominee ids (bound to each multiselect). */
  public winners: Record<number, number[]> = {};

  public readonly isFrozen = computed(() => {
    const status = this.show()?.status;
    return status === 'announced' || status === 'archived';
  });

  /** voting_closed, or published with no fan_vote categories — exactly when the API offers `announced`. */
  public readonly canAnnounce = computed(() => !!this.show()?.available_transitions.includes('announced'));

  public readonly votingOpen = computed(() => this.show()?.status === 'voting_open');

  /** "Announce Winners" in the header only leads here; this tab's Confirm & Announce replaces it. */
  public readonly replacesTransition = 'announced' as const;
  public readonly headerActions = computed<AwardShowTabAction[]>(() => {
    const actions: AwardShowTabAction[] = [];
    if (this.votingOpen()) {
      actions.push({ label: 'Refresh', variant: 'secondary', loading: this.isLoading(), run: () => this.loadTallies() });
    }
    // Offered only once announcing is possible (not as a greyed-out button all through voting).
    if (this.canAnnounce() && !this.isFrozen()) {
      actions.push({
        label: 'Confirm & Announce',
        disabled: !this.tallies() || this.isLoading(),
        loading: this.isBusy(),
        run: () => this.confirmAnnounce(),
      });
    }
    return actions;
  });

  /** Changes only when the show or its status does — not on every unrelated detail refresh. */
  private readonly reloadKey = computed(() => {
    const show = this.show();
    return show ? `${show.id}:${show.status}` : null;
  });

  constructor() {
    // Reload whenever the status changes (e.g. Close Voting from the action bar, or Announce here).
    effect(() => {
      if (this.reloadKey()) untracked(() => this.loadTallies());
    });
  }

  public loadTallies(): void {
    const show = this.show();
    if (!show) return;
    this.talliesSub?.unsubscribe();
    this.isLoading.set(true);
    this.talliesSub = this.showService
      .tallies(show.id)
      .pipe(
        finalize(() => this.isLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (res) => {
          this.winners = this.prefillWinners(res.data);
          this.tallies.set(res.data);
        },
        error: (err: unknown) => toastAwardError(this.messageService, err, 'Could Not Load Tallies.'),
      });
  }

  public winnerOptions(category: AwardTallyCategory): { value: number; label: string }[] {
    return category.nominees
      .filter((n) => !n.opted_out)
      .map((n) => ({ value: n.nominee_id, label: `${n.display_name}${n.rank ? ` (#${n.rank}, ${n.votes})` : ''}` }));
  }

  public winnerNames(category: AwardTallyCategory): string {
    const names = category.nominees.filter((n) => n.is_winner).map((n) => n.display_name);
    return names.length ? names.join(', ') : EMPTY_CELL;
  }

  public confirmAnnounce(): void {
    const show = this.show();
    const tallies = this.tallies();
    if (!show || !tallies || !this.canAnnounce()) return;

    // Curated categories (and fan votes with no votes) have no suggestion — ops must pick.
    const missing = tallies.categories.filter((c) => !this.winners[c.category_id]?.length).map((c) => `"${c.title}"`);
    if (missing.length) {
      this.messageService.error(`Pick a Winner For ${missing.join(', ')}.`);
      return;
    }

    const winners: AwardWinnersPayload = {};
    for (const c of tallies.categories) {
      winners[String(c.category_id)] = [...this.winners[c.category_id]];
    }

    const count = tallies.categories.length;
    this.state.confirmRun(
      'Confirm & Announce?',
      `Winners for ${count} categor${count === 1 ? 'y' : 'ies'} are frozen and published to the app. This cannot be undone.`,
      { acceptText: 'Announce', widthSize: 'sm' },
      () => this.showService.transition(show.id, 'announced', winners)
    );
  }

  /** Keep the ops picks that are still valid; otherwise start from the API suggestion. */
  private prefillWinners(tallies: AwardTallies): Record<number, number[]> {
    const next: Record<number, number[]> = {};
    for (const c of tallies.categories) {
      const active = new Set(c.nominees.filter((n) => !n.opted_out).map((n) => n.nominee_id));
      const kept = (this.winners[c.category_id] ?? []).filter((id) => active.has(id));
      next[c.category_id] = kept.length ? kept : c.suggested_winner_ids.filter((id) => active.has(id));
    }
    return next;
  }
}
