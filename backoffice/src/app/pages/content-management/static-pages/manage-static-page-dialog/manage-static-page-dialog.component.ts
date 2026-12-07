import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Editor, NgxEditorComponent, NgxEditorMenuComponent, type Toolbar } from 'ngx-editor';
import { InputText } from 'primeng/inputtext';
import { finalize } from 'rxjs/operators';

import type { StaticPage } from 'src/app/services/static-page.service';
import { StaticPageService } from 'src/app/services/static-page.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { NGX_EDITOR_TOOLBAR } from 'src/app/shared/constants/editor.constants';
import { toKebabCase } from 'src/app/shared/functions/slug.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface ManageStaticPageDialogData {
  mode: 'create' | 'edit';
  staticPage?: StaticPage;
}

@Component({
  selector: 'app-manage-static-page-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CommonSharedModule, NgxEditorComponent, NgxEditorMenuComponent, FormFieldComponent, InputText],
  templateUrl: './manage-static-page-dialog.component.html',
})
export class ManageStaticPageDialogComponent implements OnInit, OnDestroy {
  public readonly data = injectDialogData<ManageStaticPageDialogData>();
  private readonly staticPageService = inject(StaticPageService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  public form!: FormGroup;
  public editor!: Editor;
  public readonly toolbar: Toolbar = NGX_EDITOR_TOOLBAR;
  public readonly isSubmitting = signal(false);
  public submitted = false;

  private applyingFromApi = false;
  private slugOverridden = false;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Static Page' : 'Add Static Page';
  }

  public get isEdit(): boolean {
    return this.data.mode === 'edit';
  }

  public ngOnInit(): void {
    this.editor = new Editor();
    const page = this.data.staticPage;
    this.form = this.fb.group({
      title: [page?.title ?? '', [Validators.required, Validators.maxLength(255)]],
      slug: [page?.slug ?? '', [Validators.required, Validators.maxLength(255)]],
      content: [page?.content ?? ''],
    });

    this.applyingFromApi = true;
    if (!page) {
      this.form.patchValue({ slug: toKebabCase(this.form.get('title')?.value) }, { emitEvent: false });
    }
    this.applyingFromApi = false;
    this.slugOverridden = false;

    this.form
      .get('slug')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.applyingFromApi) {
          return;
        }
        this.slugOverridden = true;
      });

    this.form
      .get('title')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((t) => {
        if (this.applyingFromApi) {
          return;
        }
        if (!this.slugOverridden) {
          this.form.patchValue({ slug: toKebabCase(t) }, { emitEvent: false });
        }
      });
  }

  public ngOnDestroy(): void {
    this.editor.destroy();
  }

  public onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue() as { title: string; slug: string; content: string };
    const payload = {
      title: raw.title.trim(),
      slug: raw.slug.trim(),
      content: raw.content?.trim() ? raw.content : null,
    };

    this.isSubmitting.set(true);
    const request$ =
      this.data.mode === 'create'
        ? this.staticPageService.create(payload)
        : this.staticPageService.update(this.data.staticPage!.id, payload);

    request$.pipe(finalize(() => this.isSubmitting.set(false))).subscribe({
      next: () => this.dialogRef.close(true),
      error: () => {
        // Validation/API errors are handled by the global error interceptor
      },
    });
  }
}
