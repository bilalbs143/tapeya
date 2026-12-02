import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subscription, switchMap } from 'rxjs';
import { finalize } from 'rxjs/operators';

import { MaterialModule } from 'src/app/material.module';
import type { AdCampaign } from 'src/app/services/ad/ad-campaign.service';
import { AdCampaignService } from 'src/app/services/ad/ad-campaign.service';
import type { AdCreative, AdCreativeCtaType, AdCreativeSavePayload } from 'src/app/services/ad/ad-creative.service';
import { AdCreativeService } from 'src/app/services/ad/ad-creative.service';
import { BrandPartnerService } from 'src/app/services/ad/brand-partner.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import {
  FileUploadComponent,
  fileUploadRequired,
  type FileUploadValue,
} from 'src/app/shared/components/file-upload/file-upload.component';

export interface ManageAdCreativeDialogData {
  mode: 'create' | 'edit';
  creative?: AdCreative;
}

type PostSource = 'attach' | 'compose';
type ComposeType = 'image' | 'video' | 'text';

const CTA_TYPE_OPTIONS: { value: AdCreativeCtaType; label: string }[] = [
  { value: 'url', label: 'URL' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'deep_link', label: 'Deep Link' },
];

const COMPOSE_TYPE_OPTIONS: { value: ComposeType; label: string }[] = [
  { value: 'image', label: 'Image' },
  { value: 'video', label: 'Video' },
  { value: 'text', label: 'Text' },
];

@Component({
  selector: 'app-manage-ad-creative-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MaterialModule, CommonSharedModule, FileUploadComponent],
  templateUrl: './manage-ad-creative-dialog.component.html',
})
export class ManageAdCreativeDialogComponent implements OnInit, OnDestroy {
  public readonly data = inject<ManageAdCreativeDialogData>(MAT_DIALOG_DATA);
  private readonly creativeService = inject(AdCreativeService);
  private readonly campaignService = inject(AdCampaignService);
  private readonly brandPartnerService = inject(BrandPartnerService);
  private readonly dialogRef = inject(MatDialogRef<ManageAdCreativeDialogComponent, boolean>);
  private readonly fb = inject(FormBuilder);
  private readonly sub = new Subscription();

  public form!: FormGroup;
  public isSubmitting = false;
  public campaigns: AdCampaign[] = [];
  public readonly ctaTypeOptions = CTA_TYPE_OPTIONS;
  public readonly composeTypeOptions = COMPOSE_TYPE_OPTIONS;
  public readonly isCreate = this.data.mode === 'create';
  /** Post composed on an earlier submit whose creative save failed — reused on retry, no duplicate post. */
  private composedPostId: number | null = null;

  public get title(): string {
    return this.data.mode === 'edit' ? 'Edit Creative' : 'Add Creative';
  }

  public get selectedCampaign(): AdCampaign | undefined {
    const id = Number(this.form?.get('campaign_id')?.value);
    return this.campaigns.find((c) => c.id === id);
  }

  public get postSource(): PostSource {
    return (this.form?.get('post_source')?.value as PostSource) ?? 'attach';
  }

  public get composeType(): ComposeType {
    return (this.form?.get('compose_type')?.value as ComposeType) ?? 'image';
  }

  public get partnerLabel(): string {
    const campaign = this.selectedCampaign;
    if (!campaign) return 'Select a campaign first.';
    const name = campaign.brand_partner?.name?.trim();
    return name ? `Posts as ${name}` : `Brand partner #${campaign.brand_partner_id}`;
  }

  public ngOnInit(): void {
    this.initializeForm();
    this.loadCampaigns();
    this.sub.add(
      this.form.get('post_source')!.valueChanges.subscribe((source: PostSource) => this.syncPostSourceValidators(source))
    );
    this.sub.add(
      this.form.get('compose_type')!.valueChanges.subscribe(() => {
        if (this.postSource === 'compose') this.syncComposeMediaValidators();
      })
    );
    // Editing what gets composed (or the brand it posts as) means the earlier post no longer matches.
    for (const control of ['campaign_id', 'post_source', 'compose_type', 'compose_body', 'compose_media']) {
      this.sub.add(this.form.get(control)!.valueChanges.subscribe(() => (this.composedPostId = null)));
    }
  }

  public ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  private initializeForm(): void {
    const c = this.data.creative;
    this.form = this.fb.group({
      campaign_id: [c?.campaign_id ?? null, [Validators.required]],
      post_source: ['attach' as PostSource],
      post_id: [c?.post_id ?? null, [Validators.required, Validators.min(1)]],
      compose_type: ['image' as ComposeType],
      compose_body: [''],
      compose_media: [null as FileUploadValue | null],
      name: [c?.name ?? '', [Validators.required, Validators.maxLength(255)]],
      headline: [c?.headline ?? ''],
      cta_label: [c?.cta_label ?? '', [Validators.required, Validators.maxLength(64)]],
      cta_url: [c?.cta_url ?? '', [Validators.required]],
      cta_type: [c?.cta_type ?? 'url', [Validators.required]],
      disclosure_label: [c?.disclosure_label ?? 'Sponsored'],
    });

    if (!this.isCreate) {
      this.form.get('post_source')?.disable({ emitEvent: false });
    }
  }

  private syncPostSourceValidators(source: PostSource): void {
    const postId = this.form.get('post_id');
    const body = this.form.get('compose_body');
    if (source === 'attach') {
      postId?.setValidators([Validators.required, Validators.min(1)]);
      this.form.get('compose_media')?.clearValidators();
      this.form.get('compose_media')?.setValue(null, { emitEvent: false });
      body?.clearValidators();
    } else {
      postId?.clearValidators();
      postId?.setValue(null, { emitEvent: false });
      this.syncComposeMediaValidators();
    }
    postId?.updateValueAndValidity({ emitEvent: false });
    this.form.get('compose_media')?.updateValueAndValidity({ emitEvent: false });
    body?.updateValueAndValidity({ emitEvent: false });
  }

  private syncComposeMediaValidators(): void {
    const media = this.form.get('compose_media');
    const body = this.form.get('compose_body');
    if (this.composeType === 'text') {
      media?.clearValidators();
      media?.setValue(null, { emitEvent: false });
      body?.setValidators([Validators.required, Validators.maxLength(5000)]);
    } else {
      media?.setValidators([fileUploadRequired]);
      body?.clearValidators();
    }
    media?.updateValueAndValidity({ emitEvent: false });
    body?.updateValueAndValidity({ emitEvent: false });
  }

  private loadCampaigns(): void {
    this.campaignService.getList({ per_page: 100, page: 1 }).subscribe({
      next: (res) => (this.campaigns = res.data ?? []),
      error: () => (this.campaigns = []),
    });
  }

  public onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const basePayload = {
      campaign_id: Number(raw.campaign_id),
      name: String(raw.name).trim(),
      headline: String(raw.headline ?? '').trim() || null,
      cta_label: String(raw.cta_label).trim(),
      cta_url: String(raw.cta_url).trim(),
      cta_type: raw.cta_type as AdCreativeCtaType,
      disclosure_label: (raw.disclosure_label ?? '').trim() || 'Sponsored',
    };

    if (this.data.mode === 'edit' || raw.post_source === 'attach') {
      this.submitCreative({ ...basePayload, post_id: Number(raw.post_id) });
      return;
    }

    const campaign = this.selectedCampaign;
    if (!campaign?.brand_partner_id) {
      this.form.get('campaign_id')?.setErrors({ partnerMissing: true });
      return;
    }

    if (this.composedPostId) {
      this.submitCreative({ ...basePayload, post_id: this.composedPostId });
      return;
    }

    this.isSubmitting = true;
    this.brandPartnerService
      .composePost(campaign.brand_partner_id, this.buildComposeFormData())
      .pipe(
        switchMap((res) => {
          this.composedPostId = Number(res.data.id);
          return this.creativeService.create({ ...basePayload, post_id: this.composedPostId });
        }),
        finalize(() => (this.isSubmitting = false))
      )
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => {
          /* interceptor toast */
        },
      });
  }

  private submitCreative(payload: AdCreativeSavePayload): void {
    this.isSubmitting = true;
    const request$ =
      this.data.mode === 'create'
        ? this.creativeService.create(payload)
        : this.creativeService.update(this.data.creative!.id, payload);

    request$.pipe(finalize(() => (this.isSubmitting = false))).subscribe({
      next: () => this.dialogRef.close(true),
      error: () => {
        /* interceptor toast */
      },
    });
  }

  private buildComposeFormData(): FormData {
    const type = this.composeType;
    const body = String(this.form.get('compose_body')?.value ?? '').trim();
    const file = (this.form.get('compose_media')?.value as FileUploadValue | null)?.files?.[0];

    const fd = new FormData();
    fd.append('type', type);
    if (body) fd.append('body', body);
    if (file && type === 'image') fd.append('images[]', file, file.name);
    if (file && type === 'video') fd.append('video', file, file.name);
    return fd;
  }
}
