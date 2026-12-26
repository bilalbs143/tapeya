import { ChangeDetectionStrategy, Component, HostListener, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { type Observable, catchError, concatMap, finalize, from, map, of, switchMap, tap, toArray } from 'rxjs';

import { type CanLeave, confirmDiscard } from '../can-leave';

import { type AwardDuplicateResult, AwardShowService, toastAwardError } from 'src/app/services/award-show.service';
import { MediaService } from 'src/app/services/media.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';
import { applyServerValidationErrors } from 'src/app/shared/ui/form/apply-server-errors';

import { AwardShowCopyStore, type CopyProblem } from './award-show-copy.store';

const LIST_URL = '/fan-awards/shows';

/**
 * Duplicate a show: the whole show is filled in from the source and can be edited, tab by tab, before
 * anything is saved. One request creates it; newly picked images are uploaded right after.
 */
@Component({
  selector: 'app-duplicate-show-shell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CommonSharedModule],
  providers: [AwardShowCopyStore],
  templateUrl: './duplicate-show-shell.component.html',
})
export class DuplicateShowShellComponent implements OnInit, CanLeave {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly showService = inject(AwardShowService);
  private readonly mediaService = inject(MediaService);
  private readonly messageService = inject(MessageService);
  public readonly store = inject(AwardShowCopyStore);

  public readonly isSaving = signal(false);
  private created = false;

  public ngOnInit(): void {
    this.showService.getById(Number(this.route.snapshot.paramMap.get('showId'))).subscribe({
      next: (res) => this.store.load(res.data),
      error: () => {
        this.messageService.error('Failed to Load Award Show.');
        void this.router.navigate([LIST_URL]);
      },
    });
  }

  /** Route guard: leaving loses the edits. */
  public canLeave(): boolean | Observable<boolean> {
    if (this.created || !this.store.hasChanges()) return true;
    return confirmDiscard(
      this.messageService,
      'Discard This Copy?',
      'The new show has not been created. Your changes will be lost.'
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  public onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.created && this.store.hasChanges()) event.preventDefault();
  }

  public create(): void {
    const source = this.store.source();
    if (!source || this.isSaving() || this.created) return;

    const problem = this.store.firstProblem();
    if (problem) {
      this.open(problem);
      this.messageService.warning(problem.message);
      return;
    }

    this.isSaving.set(true);
    this.showService
      .duplicate(source.id, this.store.payload())
      .pipe(
        // From here the show exists: nothing that fails later may let it be created twice.
        tap(() => (this.created = true)),
        switchMap((res) => this.uploadNewImages(res.data).pipe(map((failed) => ({ show: res.data, failed })))),
        finalize(() => this.isSaving.set(false))
      )
      .subscribe({
        next: ({ show, failed }) => {
          const missing = [...show.failed_images, ...failed];
          if (missing.length) {
            this.messageService.warning(`Show Created, but These Images Are Missing. Add Them Again: ${missing.join(', ')}.`, {
              sticky: true,
            });
          } else {
            this.messageService.success('Show Created.');
          }
          void this.router.navigate([LIST_URL, show.id, 'overview']);
        },
        error: (err: unknown) => {
          applyServerValidationErrors(this.store.form, err);
          toastAwardError(this.messageService, err);
          this.openServerError(err);
        },
      });
  }

  private open(problem: Omit<CopyProblem, 'message'>): void {
    this.store.showProblems.set(true);
    this.store.form.markAllAsTouched();
    if (problem.categoryKey !== undefined) this.store.select(problem.categoryKey);
    void this.router.navigate([problem.tab], { relativeTo: this.route });
  }

  /** Error keys look like `categories.2.title`: open the tab, and the category, they are about. */
  private openServerError(err: unknown): void {
    const errors = (err as { error?: { errors?: Record<string, string[]> } } | null)?.error?.errors ?? {};
    const key = Object.keys(errors)[0];
    if (!key) return;
    this.store.setServerErrors(errors);
    const [list, index] = key.split('.');
    if (list === 'categories') this.open({ tab: 'categories', categoryKey: this.store.categories()[Number(index)]?.key });
    else this.open({ tab: list === 'sponsors' ? 'sponsors' : 'details' });
  }

  /** The show exists by now, so a failed upload is reported and never blocks the rest. */
  private uploadNewImages(show: AwardDuplicateResult): Observable<string[]> {
    const { cover, stage_artwork } = this.store.form.getRawValue();
    // Rows come back in the order they were sent.
    const uploads: { label: string; type: string; id: number | undefined; field: string; value: FileUploadValue | null }[] = [
      { label: 'Cover image', type: 'award-show', id: show.id, field: 'cover', value: cover },
      { label: 'Stage artwork', type: 'award-show', id: show.id, field: 'stage_artwork', value: stage_artwork },
      ...this.store.categories().map((c, i) => ({
        label: `${c.title} artwork`,
        type: 'award-category',
        id: show.categories[i]?.id,
        field: 'stage_artwork',
        value: c.artwork,
      })),
      ...this.store.sponsors().map((s, i) => ({
        label: `${s.name} logo`,
        type: 'award-sponsor',
        id: show.sponsors[i]?.id,
        field: 'logo',
        value: s.logo,
      })),
    ];

    return from(uploads.filter((u) => u.value?.files.length)).pipe(
      concatMap((u) =>
        u.id === undefined
          ? of(u.label)
          : this.mediaService.applyField(u.type, u.id, u.field, u.value, false).pipe(
              map(() => null),
              catchError(() => of(u.label))
            )
      ),
      toArray(),
      map((results) => results.filter((label): label is string => label !== null))
    );
  }
}
