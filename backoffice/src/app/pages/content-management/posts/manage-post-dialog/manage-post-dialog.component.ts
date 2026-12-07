import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { finalize } from 'rxjs/operators';

import type { PostType, AdminPost, PostStatus } from 'src/app/services/post.service';
import { PostService } from 'src/app/services/post.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { PostContentPreviewComponent } from 'src/app/shared/components/post-content-preview/post-content-preview.component';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManagePostDialogData {
  post: AdminPost;
}

const POST_STATUS_OPTIONS: { value: PostStatus; label: string }[] = [
  { value: 'uploading', label: 'Uploading' },
  { value: 'processing', label: 'Processing' },
  { value: 'ready', label: 'Ready' },
  { value: 'failed', label: 'Failed' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'removed', label: 'Removed' },
];

const TYPE_LABELS: Record<PostType, string> = {
  text: 'Text',
  image: 'Image',
  video: 'Video',
  repost: 'Repost',
};

@Component({
  selector: 'app-manage-post-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CommonSharedModule, PostContentPreviewComponent, FormFieldComponent, Select, Textarea],
  templateUrl: './manage-post-dialog.component.html',
})
export class ManagePostDialogComponent {
  public readonly data = injectDialogData<ManagePostDialogData>();
  private readonly postService = inject(PostService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public form!: FormGroup;
  public readonly isSubmitting = signal(false);
  public submitted = false;
  public readonly emptyCell = EMPTY_CELL;
  public readonly statusOptions = POST_STATUS_OPTIONS;

  public get post(): AdminPost {
    return this.data.post;
  }

  constructor() {
    const post = this.data.post;
    this.form = this.fb.group({
      status: [post.status, [Validators.required]],
      caption: [post.body ?? post.caption ?? '', [Validators.maxLength(2200)]],
    });
  }

  public typeLabel(): string {
    const type = this.post.type;
    if (!type) return this.emptyCell;
    return TYPE_LABELS[type] ?? type;
  }

  public creatorLabel(): string {
    const creator = this.post.creator;
    if (!creator) return this.emptyCell;
    return creator.nickname || creator.name || this.emptyCell;
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const payload = {
      status: raw.status as PostStatus,
      body: raw.caption?.trim() || null,
    };

    this.isSubmitting.set(true);
    this.postService
      .update(this.post.id, payload)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => {
          // Validation/API errors are handled by the global error interceptor
        },
      });
  }
}
