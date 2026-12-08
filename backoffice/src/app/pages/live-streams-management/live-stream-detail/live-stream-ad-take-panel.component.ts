import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';

import type { AdCreative } from 'src/app/services/ad/ad-creative.service';
import { AdCreativeService } from 'src/app/services/ad/ad-creative.service';
import type { LiveAdTake } from 'src/app/services/ad/live-ad-take.service';
import { LiveAdTakeService } from 'src/app/services/ad/live-ad-take.service';
import type { LiveStreamStatus } from 'src/app/services/live-stream.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { CreativePostPreviewPanelComponent } from 'src/app/shared/components/creative-post-preview-panel/creative-post-preview-panel.component';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import {
  creativePreviewHeading,
  liveAdTakeModeLabel,
  liveTakeCreativeOptions,
  preferredModeForCreative,
} from 'src/app/shared/functions/live-ad-take-mode.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

@Component({
  selector: 'app-live-stream-ad-take-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    InputText,
    Select,
    CommonSharedModule,
    FormFieldComponent,
    CreativePostPreviewPanelComponent,
  ],
  templateUrl: './live-stream-ad-take-panel.component.html',
})
export class LiveStreamAdTakePanelComponent implements OnInit, OnDestroy {
  public readonly streamId = input.required<number>();
  public readonly streamStatus = input<LiveStreamStatus | null>(null);
  public readonly adsAllowed = input(true);

  private readonly takeService = inject(LiveAdTakeService);
  private readonly creativeService = inject(AdCreativeService);
  private readonly messageService = inject(MessageService);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();

  public readonly emptyCell = EMPTY_CELL;
  public readonly approvedCreatives = signal<AdCreative[]>([]);
  public readonly activeTake = signal<LiveAdTake | null>(null);
  public readonly elapsedLabel = signal('00:00');
  public readonly isLoading = signal(false);
  public readonly isSubmitting = signal(false);
  public readonly isEnding = signal(false);
  public readonly previewOpen = signal(false);
  /** Bumps OnPush reads of reactive form values. */
  private readonly formTick = signal(0);

  public readonly form = this.fb.group({
    creative_id: [null as number | null, [Validators.required]],
    note: [''],
  });

  public readonly creativeSelectOptions = computed(() => liveTakeCreativeOptions(this.approvedCreatives()));

  public readonly selectedCreative = computed(() => {
    this.formTick();
    const id = Number(this.form.get('creative_id')?.value);
    return this.approvedCreatives().find((c) => c.id === id) ?? null;
  });

  public readonly previewHeading = computed(() => creativePreviewHeading(this.selectedCreative()));

  public readonly canPreview = computed(() => !!this.selectedCreative()?.post_id && !this.isSubmitting());

  public readonly canPlay = computed(() => {
    this.formTick();
    const creative = this.selectedCreative();
    const status = this.streamStatus();
    const statusOk = status === 'live' || status === 'starting';
    return (
      this.form.valid &&
      this.adsAllowed() &&
      statusOk &&
      !this.isSubmitting() &&
      !!creative &&
      preferredModeForCreative(creative) != null
    );
  });

  constructor() {
    effect((onCleanup) => {
      const take = this.activeTake();
      if (!take?.started_at) {
        this.elapsedLabel.set('00:00');
        return;
      }
      this.tickElapsed(take.started_at);
      const timer = setInterval(() => this.tickElapsed(take.started_at!), 1000);
      onCleanup(() => clearInterval(timer));
    });
  }

  public ngOnInit(): void {
    this.sub.add(
      this.form.get('creative_id')!.valueChanges.subscribe(() => {
        this.previewOpen.set(false);
        this.formTick.update((n) => n + 1);
      })
    );
    this.sub.add(
      this.form.valueChanges.subscribe(() => {
        this.formTick.update((n) => n + 1);
      })
    );
    this.reload();
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public reload(): void {
    this.loadCreatives();
    this.loadActiveTake();
  }

  public modeLabel(mode: string | null | undefined): string {
    return liveAdTakeModeLabel(mode, this.emptyCell);
  }

  public preview(): void {
    if (!this.canPreview()) return;
    this.previewOpen.update((open) => !open);
  }

  public play(): void {
    if (!this.canPlay()) return;
    const existing = this.activeTake();
    if (existing) {
      const label = existing.creative?.name ?? `#${existing.creative_id}`;
      this.sub.add(
        this.messageService
          .prompt('Replace on-air take?', `Replace "${label}" with the selected creative?`, {
            acceptText: 'Replace',
            rejectText: 'Cancel',
            danger: true,
          })
          .afterClosed()
          .subscribe((confirmed) => {
            if (confirmed) this.doPlay();
          })
      );
      return;
    }
    this.doPlay();
  }

  public stop(): void {
    const take = this.activeTake();
    if (!take || this.isEnding()) return;
    this.isEnding.set(true);
    this.takeService
      .end(take.id)
      .pipe(finalize(() => this.isEnding.set(false)))
      .subscribe({
        next: () => this.activeTake.set(null),
        error: () => {
          /* interceptor toast */
        },
      });
  }

  private doPlay(): void {
    const creative = this.selectedCreative();
    const mode = creative ? preferredModeForCreative(creative) : null;
    if (!creative || !mode) {
      this.messageService.error('Selected creative cannot be played on this stream.');
      return;
    }

    this.isSubmitting.set(true);
    this.takeService
      .create({
        creative_id: creative.id,
        mode,
        stream_ids: [this.streamId()],
        replace: true,
        note: (this.form.get('note')?.value ?? '').trim() || null,
      })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (res) => {
          this.activeTake.set(res.data ?? null);
          this.form.patchValue({ note: '' });
          this.previewOpen.set(false);
        },
        error: () => {
          /* interceptor toast */
        },
      });
  }

  private tickElapsed(startedAt: string): void {
    const startMs = Date.parse(startedAt);
    if (!Number.isFinite(startMs)) {
      this.elapsedLabel.set('00:00');
      return;
    }
    this.elapsedLabel.set(formatElapsed(Date.now() - startMs));
  }

  private loadCreatives(): void {
    this.creativeService
      .getList({
        'filter[status]': 'approved',
        'filter[product_family]': 'watch',
        per_page: 100,
        page: 1,
      })
      .subscribe({
        next: (res) => {
          this.approvedCreatives.set(res.data ?? []);
          this.formTick.update((n) => n + 1);
        },
        error: () => {
          this.approvedCreatives.set([]);
          this.messageService.error('Failed to load Watch creatives.');
        },
      });
  }

  private loadActiveTake(): void {
    this.isLoading.set(true);
    this.takeService
      .getList({
        'filter[status]': 'live',
        'filter[stream_id]': this.streamId(),
        per_page: 5,
        page: 1,
      })
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (res) => {
          this.activeTake.set(res.data?.[0] ?? null);
        },
        error: () => {
          this.activeTake.set(null);
          this.messageService.error('Failed to load active ad take.');
        },
      });
  }
}
