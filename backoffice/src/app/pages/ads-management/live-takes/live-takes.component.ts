import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal, DestroyRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { Checkbox } from 'primeng/checkbox';
import { InputText } from 'primeng/inputtext';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Observable, Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';

import type { AdCreative } from 'src/app/services/ad/ad-creative.service';
import { AdCreativeService } from 'src/app/services/ad/ad-creative.service';
import type { CreateLiveAdTakePayload, LiveAdTake, LiveAdTakeMode } from 'src/app/services/ad/live-ad-take.service';
import { LiveAdTakeService } from 'src/app/services/ad/live-ad-take.service';
import { LiveStreamService, type LiveStreamListItem } from 'src/app/services/live-stream.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import type { PageEvent } from 'src/app/shared/components/paginator/page-event';
import { PAGINATOR_CONFIG } from 'src/app/shared/config/paginator.config';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { onListPaginationChange } from 'src/app/shared/functions/list-page-paging.function';
import { bindListPageLoads, createListPageState } from 'src/app/shared/functions/list-page-state';
import { buildListParams } from 'src/app/shared/functions/list-params.function';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

const MODE_OPTIONS: { value: LiveAdTakeMode; label: string }[] = [
  { value: 'overlay', label: 'Overlay' },
  { value: 'break', label: 'Break / Mid-Roll' },
];

@Component({
  selector: 'app-live-ad-takes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    TablerIconsModule,
    InputText,
    Select,
    MultiSelect,
    Checkbox,
    TableModule,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './live-takes.component.html',
})
export class LiveAdTakesComponent implements OnInit, OnDestroy {
  public readonly trackByRowId = trackByRowId;

  private readonly takeService = inject(LiveAdTakeService);
  private readonly creativeService = inject(AdCreativeService);
  private readonly liveStreamService = inject(LiveStreamService);
  private readonly messageService = inject(MessageService);
  private readonly paginatorConfig = inject(PAGINATOR_CONFIG);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();
  private readonly destroyRef = inject(DestroyRef);

  public readonly modeOptions = MODE_OPTIONS;
  public readonly emptyCell = EMPTY_CELL;
  public readonly tableColumnCount = 7;

  private readonly list = createListPageState<LiveAdTake>();
  private readonly reloadList = bindListPageLoads(this.list, () => this.fetchList(), this.destroyRef);
  public readonly rows = this.list.rows;
  public readonly hasError = this.list.hasError;
  public readonly showSkeleton = this.list.showSkeleton;
  public readonly showRefetchBar = this.list.showRefetchBar;
  public readonly approvedCreatives = signal<AdCreative[]>([]);
  public readonly liveStreams = signal<LiveStreamListItem[]>([]);
  public makeLiveForm!: FormGroup;
  public readonly isLoading = this.list.isLoading;
  public readonly isLoadingStreams = signal(false);
  public readonly isSubmitting = signal(false);
  public readonly endingId = signal<number | null>(null);
  public readonly isEndingAll = signal(false);
  public readonly totalRecords = this.list.totalRecords;
  public currentPage = 0;
  public pageSize: number;

  public readonly creativeSelectOptions = computed(() =>
    this.approvedCreatives().map((c) => ({ label: `${c.name} (#${c.id})`, value: c.id }))
  );

  public readonly streamSelectOptions = computed(() =>
    this.liveStreams().map((s) => ({ label: this.streamLabel(s), value: s.id }))
  );

  /** Bumped on make-live form changes so OnPush re-evaluates `canMakeLive()`. */
  private readonly makeLiveFormTick = signal(0);

  constructor() {
    this.pageSize = this.paginatorConfig.pageSize;
  }

  public ngOnInit(): void {
    this.makeLiveForm = this.fb.group({
      creative_id: [null as number | null, [Validators.required]],
      mode: ['overlay' as LiveAdTakeMode, [Validators.required]],
      stream_ids: [[] as number[], [Validators.required, Validators.minLength(1)]],
      replace: [true],
      note: [''],
    });
    this.sub.add(
      this.makeLiveForm.valueChanges.subscribe(() => {
        this.makeLiveFormTick.update((n) => n + 1);
      })
    );
    this.reloadAll();
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  public readonly selectedCreative = computed(() => {
    const id = Number(this.makeLiveForm?.get('creative_id')?.value);
    return this.approvedCreatives().find((c) => c.id === id);
  });

  public canMakeLive(): boolean {
    this.makeLiveFormTick();
    return this.makeLiveForm.valid && this.selectedCreative()?.status === 'approved' && !this.isSubmitting();
  }

  public modeLabel(mode: string | null | undefined): string {
    return MODE_OPTIONS.find((o) => o.value === mode)?.label ?? mode ?? this.emptyCell;
  }

  public streamLabel(stream: LiveStreamListItem): string {
    const title = stream.title?.trim() || `Stream #${stream.id}`;
    return `${title} (#${stream.id})`;
  }

  public takeStreamsLabel(row: LiveAdTake): string {
    if (row.streams?.length) {
      return row.streams.map((s) => s.title?.trim() || `#${s.id}`).join(', ');
    }
    if (row.stream_ids?.length) {
      return row.stream_ids.map((id) => `#${id}`).join(', ');
    }
    return this.emptyCell;
  }

  public onPaginationChange(event: PageEvent): void {
    onListPaginationChange(this, event);
  }

  public reloadAll(): void {
    this.loadHttpData();
    this.loadApprovedCreatives();
    this.loadLiveStreams();
  }

  public loadHttpData(pageOverride?: number, perPageOverride?: number): void {
    if (pageOverride !== undefined) this.currentPage = pageOverride;
    if (perPageOverride !== undefined) this.pageSize = perPageOverride;
    this.reloadList();
  }

  private fetchList(): Observable<{ data?: LiveAdTake[]; meta?: { total?: number } }> {
    const params = {
      ...buildListParams(this.currentPage, this.pageSize, null, {}),
      'filter[status]': 'live',
    } as Record<string, unknown>;
    return this.takeService.getList(params);
  }

  public loadApprovedCreatives(): void {
    this.creativeService.getList({ 'filter[status]': 'approved', per_page: 100, page: 1 }).subscribe({
      next: (res) => this.approvedCreatives.set(res.data ?? []),
      error: () => {
        this.approvedCreatives.set([]);
        this.messageService.error('Failed to load approved creatives.');
      },
    });
  }

  public loadLiveStreams(): void {
    this.isLoadingStreams.set(true);
    this.liveStreamService.listStreams({ 'filter[status]': 'live', per_page: 100, page: 1 }).subscribe({
      next: (res) => {
        this.liveStreams.set(res.data ?? []);
        this.isLoadingStreams.set(false);
      },
      error: () => {
        this.liveStreams.set([]);
        this.isLoadingStreams.set(false);
        this.messageService.error('Failed to load live streams.');
      },
    });
  }

  public makeLive(): void {
    if (!this.canMakeLive()) {
      this.makeLiveForm.markAllAsTouched();
      return;
    }
    const raw = this.makeLiveForm.getRawValue();
    const payload: CreateLiveAdTakePayload = {
      creative_id: Number(raw.creative_id),
      mode: raw.mode as LiveAdTakeMode,
      stream_ids: (raw.stream_ids ?? []).map((id: number) => Number(id)),
      replace: !!raw.replace,
      note: (raw.note ?? '').trim() || null,
    };

    this.isSubmitting.set(true);
    this.takeService
      .create(payload)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => {
          this.makeLiveForm.patchValue({ note: '' });
          this.currentPage = 0;
          this.loadHttpData();
        },
        error: () => this.messageService.error('Failed to make ad take live.'),
      });
  }

  public endTake(row: LiveAdTake): void {
    this.endingId.set(row.id);
    this.takeService.end(row.id).subscribe({
      next: () => {
        this.endingId.set(null);
        this.loadHttpData();
      },
      error: () => {
        this.endingId.set(null);
        this.messageService.error('Failed to end ad take.');
      },
    });
  }

  public endAll(): void {
    this.sub.add(
      this.messageService
        .prompt('End All Takes?', 'End every on-air ad take across all streams?', {
          acceptText: 'End All',
          rejectText: 'Cancel',
          danger: true,
        })
        .afterClosed()
        .subscribe((confirmed) => {
          if (!confirmed) return;
          this.isEndingAll.set(true);
          this.takeService.endAll({}).subscribe({
            next: () => {
              this.isEndingAll.set(false);
              this.currentPage = 0;
              this.loadHttpData();
            },
            error: () => {
              this.isEndingAll.set(false);
              this.messageService.error('Failed to end all ad takes.');
            },
          });
        })
    );
  }
}
