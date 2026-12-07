import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Select } from 'primeng/select';
import { finalize } from 'rxjs/operators';

import type { PostReport, PostReportStatus } from 'src/app/services/post-report.service';
import { PostReportService } from 'src/app/services/post-report.service';
import type { AdminPost } from 'src/app/services/post.service';
import { PostService } from 'src/app/services/post.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { PostContentPreviewComponent } from 'src/app/shared/components/post-content-preview/post-content-preview.component';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManagePostReportDialogData {
  report: PostReport;
}

const REPORT_STATUS_OPTIONS: { value: PostReportStatus; label: string }[] = [
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'actioned', label: 'Actioned' },
];

const TYPE_LABELS: Record<string, string> = {
  text: 'Text',
  image: 'Image',
  video: 'Video',
  repost: 'Repost',
};

@Component({
  selector: 'app-manage-post-report-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CommonSharedModule, PostContentPreviewComponent, FormFieldComponent, Select],
  templateUrl: './manage-post-report-dialog.component.html',
})
export class ManagePostReportDialogComponent {
  public readonly data = injectDialogData<ManagePostReportDialogData>();
  private readonly postReportService = inject(PostReportService);
  private readonly postService = inject(PostService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly isLoadingPost = signal(false);
  public postLoadFailed = false;
  public post: AdminPost | null = null;
  public readonly emptyCell = EMPTY_CELL;
  public readonly statusOptions = REPORT_STATUS_OPTIONS;

  public get report(): PostReport {
    return this.data.report;
  }

  constructor() {
    this.form = this.fb.group({
      status: [this.report.status === 'open' ? 'reviewed' : this.report.status, [Validators.required]],
    });

    const postId = this.report.post_id || this.report.post?.id;
    if (!postId) {
      this.postLoadFailed = true;
      return;
    }

    this.isLoadingPost.set(true);
    this.postService
      .getById(postId)
      .pipe(finalize(() => this.isLoadingPost.set(false)))
      .subscribe({
        next: (res) => {
          this.post = res.data ?? null;
          if (!this.post) this.postLoadFailed = true;
        },
        error: () => {
          this.postLoadFailed = true;
        },
      });
  }

  public reporterLabel(): string {
    const reporter = this.report.reporter;
    if (!reporter) return this.emptyCell;
    return reporter.nickname || reporter.name || this.emptyCell;
  }

  public typeLabel(): string {
    const type = this.post?.type || this.report.post?.type;
    if (!type) return this.emptyCell;
    return TYPE_LABELS[type] ?? type;
  }

  public creatorLabel(): string {
    const creator = this.post?.creator;
    if (!creator) return this.emptyCell;
    return creator.nickname || creator.name || this.emptyCell;
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const status = this.form.getRawValue().status as PostReportStatus;
    this.isSubmitting.set(true);
    this.postReportService
      .update(this.report.id, { status })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => {
          // Validation/API errors are handled by the global error interceptor
        },
      });
  }
}
