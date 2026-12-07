import { Component } from '@angular/core';
import { TablerIconsModule } from 'angular-tabler-icons';
import { ImageCropperComponent, ImageCroppedEvent, ImageTransform } from 'ngx-image-cropper';
import { Button } from 'primeng/button';

import { CommonSharedModule } from 'src/app/shared/common.module';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';

export interface AvatarCropDialogData {
  imageFile: File;
}

export type AvatarCropDialogResult = File | undefined;

const ZOOM_STEP = 0.1;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;

@Component({
  selector: 'app-avatar-crop-dialog',
  standalone: true,
  imports: [CommonSharedModule, TablerIconsModule, ImageCropperComponent, Button],
  template: `
    <app-dialog-wrapper title="Adjust Photo">
      <div class="dialog-body">
        <div class="overflow-hidden rounded-xl bg-black/5 dark:bg-white/5">
          <image-cropper
            [imageFile]="data.imageFile"
            [maintainAspectRatio]="true"
            [aspectRatio]="3 / 4"
            [resizeToWidth]="384"
            [resizeToHeight]="512"
            [transform]="transform"
            outputType="blob"
            format="jpeg"
            backgroundColor="#ffffff"
            (imageCropped)="onCropped($event)"
            class="max-h-[300px]"
          />
        </div>

        <!-- Zoom controls -->
        <div class="mt-3 flex items-center justify-center gap-3">
          <p-button
            type="button"
            [text]="true"
            [rounded]="true"
            severity="secondary"
            ariaLabel="Zoom Out"
            [disabled]="scale <= zoomMin"
            title="Zoom Out"
            (onClick)="zoomOut()"
          >
            <i-tabler name="zoom-out" class="size-4.5!"></i-tabler>
          </p-button>

          <div class="relative h-1.5 w-40 rounded-full bg-[var(--n-20)]">
            <div class="h-full rounded-full bg-primary" [style.width.%]="zoomPercent"></div>
            <input
              type="range"
              class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              [min]="zoomMin"
              [max]="zoomMax"
              [step]="zoomStep"
              [value]="scale"
              (input)="onSlider($event)"
            />
          </div>

          <p-button
            type="button"
            [text]="true"
            [rounded]="true"
            severity="secondary"
            ariaLabel="Zoom In"
            [disabled]="scale >= zoomMax"
            title="Zoom In"
            (onClick)="zoomIn()"
          >
            <i-tabler name="zoom-in" class="size-4.5!"></i-tabler>
          </p-button>

          <span class="w-10 text-center text-xs text-muted">{{ scaleLabel }}</span>
        </div>
      </div>

      <div class="dialog-actions">
        <app-ui-button variant="ghost" (click)="dialogRef.close()">Cancel</app-ui-button>
        <app-ui-button variant="primary" [disabled]="!croppedBlob" (click)="apply()">Apply</app-ui-button>
      </div>
    </app-dialog-wrapper>
  `,
})
export class AvatarCropDialogComponent {
  public readonly data = injectDialogData<AvatarCropDialogData>();
  public readonly dialogRef = injectDialogRef();

  public croppedBlob: Blob | null = null;
  public scale = 1;
  public transform: ImageTransform = { scale: 1 };

  public readonly zoomMin = ZOOM_MIN;
  public readonly zoomMax = ZOOM_MAX;
  public readonly zoomStep = ZOOM_STEP;

  public get zoomPercent(): number {
    return ((this.scale - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN)) * 100;
  }

  public get scaleLabel(): string {
    return `${Math.round(this.scale * 100)}%`;
  }

  public zoomIn(): void {
    this.setScale(Math.min(this.scale + ZOOM_STEP, ZOOM_MAX));
  }

  public zoomOut(): void {
    this.setScale(Math.max(this.scale - ZOOM_STEP, ZOOM_MIN));
  }

  public onSlider(event: Event): void {
    this.setScale(Number((event.target as HTMLInputElement).value));
  }

  public onCropped(event: ImageCroppedEvent): void {
    this.croppedBlob = event.blob ?? null;
  }

  public apply(): void {
    if (!this.croppedBlob) return;
    const file = new File([this.croppedBlob], 'avatar-384x512.jpg', { type: 'image/jpeg' });
    this.dialogRef.close(file);
  }

  private setScale(value: number): void {
    this.scale = Math.round(value * 100) / 100;
    this.transform = { ...this.transform, scale: this.scale };
  }
}
