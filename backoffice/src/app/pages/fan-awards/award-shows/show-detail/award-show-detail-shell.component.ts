import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { EMPTY, catchError, filter, map, switchMap, tap } from 'rxjs';

import {
  AWARD_TRANSITION_LABELS,
  AwardShowService,
  type AwardShowStatus,
  toastAwardError,
} from 'src/app/services/award-show.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';

import { AwardShowDetailStateService } from './award-show-detail-state.service';
import { type HasAwardShowTabActions, hasAwardShowTabActions } from './award-show-tab-action';

const LIST_URL = '/fan-awards/shows';

const TRANSITION_PROMPTS: Partial<Record<AwardShowStatus, string>> = {
  published: 'The show becomes visible on the app hub. Nominees can still be edited until voting opens.',
  voting_open: 'Fans can start voting. Fan vote nominees are frozen (use opt-out instead of removing).',
  voting_closed: 'Voting stops now. You can then confirm winners on the Results tab.',
  archived: 'The show moves to the past shows list. This cannot be undone.',
};

@Component({
  selector: 'app-award-show-detail-shell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CommonSharedModule],
  providers: [AwardShowDetailStateService],
  templateUrl: './award-show-detail-shell.component.html',
})
export class AwardShowDetailShellComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly showService = inject(AwardShowService);
  private readonly messageService = inject(MessageService);
  private readonly state = inject(AwardShowDetailStateService);

  public readonly show = this.state.show;
  public readonly isBusy = this.state.isBusy;
  public readonly isLoading = signal(true);
  /** Transition whose button shows the spinner while `isBusy`. */
  public readonly pendingTransition = signal<AwardShowStatus | null>(null);

  /** The routed tab, when it has header actions (Add Category, Add Sponsor, Reveal Next, …). */
  private readonly actionTab = signal<HasAwardShowTabActions | null>(null);
  public readonly tabActions = computed(() => this.actionTab()?.headerActions() ?? []);

  public readonly transitions = computed(() => {
    const show = this.show();
    if (!show) return [];
    const replaced = this.actionTab()?.replacesTransition;
    return show.available_transitions
      .filter((status) => status !== replaced)
      .map((status) => ({ status, label: AWARD_TRANSITION_LABELS[status] }));
  });

  public ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => Number(params.get('showId'))),
        filter((id) => {
          if (!id) void this.router.navigate([LIST_URL]);
          return !!id;
        }),
        tap(() => {
          this.isLoading.set(true);
          this.state.set(null);
        }),
        // switchMap: a quick change of :showId drops the stale request.
        switchMap((id) =>
          this.showService.getById(id).pipe(
            catchError(() => {
              this.messageService.error('Failed to Load Award Show.');
              void this.router.navigate([LIST_URL]);
              return EMPTY;
            })
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((res) => {
        this.state.set(res.data);
        this.isLoading.set(false);
      });
  }

  public onOutletActivate(component: unknown): void {
    this.actionTab.set(hasAwardShowTabActions(component) ? component : null);
  }

  public onOutletDeactivate(): void {
    this.actionTab.set(null);
  }

  public runTransition(target: AwardShowStatus): void {
    const show = this.show();
    if (!show) return;

    // Announcing freezes winners — always confirm them on the Results tab first.
    if (target === 'announced') {
      this.messageService.info('Review the Tallies and Confirm Winners to Announce.');
      void this.router.navigate(['results'], { relativeTo: this.route });
      return;
    }

    const label = AWARD_TRANSITION_LABELS[target];
    this.state.confirmRun(
      `${label}?`,
      TRANSITION_PROMPTS[target] ?? `Move "${show.name}" to ${label}?`,
      { acceptText: label, danger: target === 'archived', widthSize: 'sm' },
      () => {
        this.pendingTransition.set(target);
        return this.showService.transition(show.id, target);
      }
    );
  }

  public confirmDelete(): void {
    const show = this.show();
    if (!show) return;
    this.messageService
      .prompt(
        'Delete Award Show?',
        `Permanently delete "${show.name}" with its categories, nominees and sponsors? This cannot be undone.`,
        { acceptText: 'Delete', rejectText: 'Cancel', danger: true }
      )
      .afterClosed()
      .pipe(switchMap((confirmed) => (confirmed ? this.showService.delete(show.id) : EMPTY)))
      .subscribe({
        next: () => {
          // No show left, so unsaved Overview edits must not hold the page open.
          this.state.set(null);
          void this.router.navigate([LIST_URL]);
        },
        error: (err: unknown) => toastAwardError(this.messageService, err),
      });
  }
}
