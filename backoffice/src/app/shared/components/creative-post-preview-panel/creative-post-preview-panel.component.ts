import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';

import { PostService, type AdminPost } from 'src/app/services/post.service';
import { PostContentPreviewComponent } from 'src/app/shared/components/post-content-preview/post-content-preview.component';

@Component({
  selector: 'app-creative-post-preview-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PostContentPreviewComponent],
  templateUrl: './creative-post-preview-panel.component.html',
})
export class CreativePostPreviewPanelComponent {
  public readonly postId = input.required<number>();
  public readonly heading = input<string | null>(null);

  private readonly postService = inject(PostService);

  public readonly post = signal<AdminPost | null>(null);
  public readonly isLoading = signal(false);
  public readonly loadFailed = signal(false);

  constructor() {
    effect((onCleanup) => {
      const id = this.postId();
      if (!id) {
        this.post.set(null);
        this.loadFailed.set(false);
        this.isLoading.set(false);
        return;
      }

      let cancelled = false;
      this.isLoading.set(true);
      this.loadFailed.set(false);
      this.post.set(null);

      const sub = this.postService.getById(id).subscribe({
        next: (res) => {
          if (cancelled) return;
          this.post.set(res.data);
          this.isLoading.set(false);
        },
        error: () => {
          if (cancelled) return;
          this.loadFailed.set(true);
          this.isLoading.set(false);
        },
      });

      onCleanup(() => {
        cancelled = true;
        sub.unsubscribe();
      });
    });
  }
}
