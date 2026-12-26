import { Injectable, computed, inject, signal } from '@angular/core';
import { FormBuilder, type ValidatorFn, Validators } from '@angular/forms';

import { MISSING_VOTING_DATE, missingVotingDate, toIsoDateTime } from '../award-datetime.function';

import type { AwardDuplicatePayload, AwardShowDetail } from 'src/app/services/award-show.service';
import type { FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';

import {
  type CopyCategory,
  type CopyNominee,
  type CopySponsor,
  MAX_ROWS,
  categoryProblem,
  copyLineUp,
  copyableNominees,
  keepsImage,
  lineUpPayload,
  mergeNominees,
  moveByKey,
  newCategory,
  newSponsor,
  sponsorProblem,
} from './award-show-copy';

const NAME_MAX = 191;

/** `Validators.required` accepts spaces, which are trimmed away on save. */
const notBlank: ValidatorFn = ({ value }) => (!value || value.trim() ? null : { server: 'Name Is Required.' });

/** Where the first problem is, so the page can open it. */
export interface CopyProblem {
  tab: 'details' | 'categories' | 'sponsors';
  message: string;
  categoryKey?: number;
}

/** The unsaved new show, shared by the duplicate page's tabs. Provided by the page, one per visit. */
// eslint-disable-next-line @angular-eslint/use-injectable-provided-in -- one instance per page via `providers`
@Injectable()
export class AwardShowCopyStore {
  private readonly fb = inject(FormBuilder);

  public readonly source = signal<AwardShowDetail | null>(null);
  private readonly categoryRows = signal<CopyCategory[]>([]);
  private readonly sponsorRows = signal<CopySponsor[]>([]);
  public readonly categories = computed(() => this.categoryRows().filter((c) => !c.leftOut));
  public readonly sponsors = computed(() => this.sponsorRows().filter((s) => !s.leftOut));
  /** Left out of the new show, restorable until it is created. */
  public readonly leftOutCategories = computed(() => this.categoryRows().filter((c) => c.leftOut));
  public readonly leftOutSponsors = computed(() => this.sponsorRows().filter((s) => s.leftOut));
  /** What the server said about a row, by row key; cleared once the row is edited. */
  private readonly serverErrors = signal<ReadonlyMap<number, string>>(new Map());
  private readonly selectedKey = signal<number | null>(null);
  /** Turned on by the first Create, so an untouched new row isn't red straight away. */
  public readonly showProblems = signal(false);
  private readonly lineUpEdited = signal(false);

  public readonly selected = computed(
    () => this.categories().find((c) => c.key === this.selectedKey()) ?? this.categories()[0] ?? null
  );
  public readonly nomineeCount = computed(() => this.categories().reduce((n, c) => n + c.nominees.length, 0));

  public readonly form = this.fb.group({
    name: this.fb.nonNullable.control('', [Validators.required, notBlank, Validators.maxLength(NAME_MAX)]),
    description: this.fb.nonNullable.control('', [Validators.maxLength(5000)]),
    voting_opens_at_date: this.fb.control<Date | null>(null),
    voting_opens_at_time: this.fb.nonNullable.control(''),
    voting_closes_at_date: this.fb.control<Date | null>(null),
    voting_closes_at_time: this.fb.nonNullable.control(''),
    hub_priority: this.fb.nonNullable.control(0, [Validators.required, Validators.min(-1000), Validators.max(1000)]),
    ceremony_enabled: this.fb.nonNullable.control(false),
    cover: this.fb.control<FileUploadValue | null>(null),
    stage_artwork: this.fb.control<FileUploadValue | null>(null),
    copy_theme: this.fb.nonNullable.control(true),
    copy_sections: this.fb.nonNullable.control(true),
  });

  public load(source: AwardShowDetail): void {
    const image = (url: string | null) => (url ? { files: [], existingUrls: [url] } : null);
    this.form.reset({
      name: `${source.name} (Copy)`.slice(0, NAME_MAX),
      description: source.description ?? '',
      hub_priority: source.hub_priority,
      ceremony_enabled: source.ceremony_enabled,
      cover: image(source.cover_url),
      stage_artwork: image(source.stage_artwork_url),
    });
    const { categories, sponsors } = copyLineUp(source);
    this.categoryRows.set(categories);
    this.sponsorRows.set(sponsors);
    this.serverErrors.set(new Map());
    this.selectedKey.set(null);
    this.showProblems.set(false);
    this.lineUpEdited.set(false);
    this.source.set(source);
  }

  public hasChanges(): boolean {
    return this.form.dirty || this.lineUpEdited();
  }

  public categoryIssue(category: CopyCategory): string | null {
    return this.serverErrors().get(category.key) ?? (this.showProblems() ? categoryProblem(category) : null);
  }

  public sponsorIssue(sponsor: CopySponsor): string | null {
    return this.serverErrors().get(sponsor.key) ?? (this.showProblems() ? sponsorProblem(sponsor) : null);
  }

  /** Marks the rows a rejected save complained about. Keys look like `categories.2.user_ids.0`. */
  public setServerErrors(errors: Record<string, string[]>): void {
    const byRow = new Map<number, string>();
    for (const [path, messages] of Object.entries(errors)) {
      const [list, index] = path.split('.');
      const rows = list === 'categories' ? this.categories() : list === 'sponsors' ? this.sponsors() : [];
      const key = rows[Number(index)]?.key;
      if (key !== undefined) byRow.set(key, [byRow.get(key), ...messages].filter(Boolean).join(' '));
    }
    this.serverErrors.set(byRow);
  }

  // ── Categories ───────────────────────────────────────────────────────────

  public select(key: number): void {
    this.selectedKey.set(key);
  }

  public addCategory(): void {
    const category = newCategory();
    this.editCategories((rows) => [...rows, category]);
    this.select(category.key);
  }

  public patchCategory(key: number, patch: Partial<CopyCategory>): void {
    this.editCategories((rows) => rows.map((c) => (c.key === key ? { ...c, ...patch } : c)));
    this.clearServerError(key);
  }

  public moveCategory(key: number, delta: 1 | -1): void {
    this.editCategories((rows) => moveByKey(rows, key, delta));
  }

  public leaveOutCategory(category: CopyCategory): void {
    const index = this.categories().indexOf(category);
    this.patchCategory(category.key, { leftOut: true });
    const next = this.categories()[index] ?? this.categories()[index - 1];
    this.selectedKey.set(next?.key ?? null);
  }

  public restoreCategory(category: CopyCategory): void {
    this.patchCategory(category.key, { leftOut: false });
    this.select(category.key);
  }

  // ── Nominees ─────────────────────────────────────────────────────────────

  public addNominees(category: CopyCategory, nominees: CopyNominee[]): void {
    // Read the row again: the add-player dialog can outlive the one the caller holds.
    const current = this.categories().find((c) => c.key === category.key);
    if (current) this.patchCategory(current.key, { nominees: mergeNominees(current.nominees, nominees) });
  }

  public removeAllNominees(): void {
    this.editCategories((rows) => rows.map((c) => (c.leftOut ? c : { ...c, nominees: [] })));
    this.serverErrors.set(new Map());
  }

  /** The nominees this category had in the source show; empty for a new category. */
  public originalNominees(category: CopyCategory): CopyNominee[] {
    const original = this.source()?.categories.find((c) => c.id === category.sourceId);
    return original ? copyableNominees(original) : [];
  }

  // ── Sponsors ─────────────────────────────────────────────────────────────

  public addSponsor(): void {
    this.editSponsors((rows) => [...rows, newSponsor()]);
  }

  public patchSponsor(key: number, patch: Partial<CopySponsor>): void {
    this.editSponsors((rows) => rows.map((s) => (s.key === key ? { ...s, ...patch } : s)));
    this.clearServerError(key);
  }

  public moveSponsor(key: number, delta: 1 | -1): void {
    this.editSponsors((rows) => moveByKey(rows, key, delta));
  }

  public leaveOutSponsor(sponsor: CopySponsor): void {
    this.patchSponsor(sponsor.key, { leftOut: true });
  }

  public restoreSponsor(sponsor: CopySponsor): void {
    this.patchSponsor(sponsor.key, { leftOut: false });
  }

  // ── Save ─────────────────────────────────────────────────────────────────

  public firstProblem(): CopyProblem | null {
    if (this.form.invalid) return { tab: 'details', message: 'Check the Highlighted Fields.' };
    if (missingVotingDate(this.form.getRawValue())) return { tab: 'details', message: MISSING_VOTING_DATE };
    const { voting_opens_at: opens, voting_closes_at: closes } = this.dates();
    if (opens && closes && new Date(closes) <= new Date(opens)) {
      return { tab: 'details', message: 'Voting Must Close After It Opens.' };
    }
    if (this.categories().length > MAX_ROWS)
      return { tab: 'categories', message: `A Show Can Have at Most ${MAX_ROWS} Categories.` };
    const category = this.categories().find(categoryProblem);
    if (category) {
      const message = `${category.title || 'Untitled Category'}: ${categoryProblem(category)}`;
      return { tab: 'categories', message, categoryKey: category.key };
    }
    if (this.sponsors().length > MAX_ROWS) return { tab: 'sponsors', message: `A Show Can Have at Most ${MAX_ROWS} Sponsors.` };
    const sponsor = this.sponsors().find(sponsorProblem);
    if (sponsor) return { tab: 'sponsors', message: `${sponsor.name || 'New Sponsor'}: ${sponsorProblem(sponsor)}` };
    return null;
  }

  public payload(): AwardDuplicatePayload {
    const v = this.form.getRawValue();
    return {
      name: v.name.trim(),
      description: v.description.trim() || null,
      ...this.dates(),
      ceremony_enabled: v.ceremony_enabled,
      hub_priority: Number(v.hub_priority),
      copy_theme: v.copy_theme,
      copy_sections: v.copy_sections,
      copy_cover: keepsImage(v.cover),
      copy_stage_artwork: keepsImage(v.stage_artwork),
      ...lineUpPayload(this.categories(), this.sponsors()),
    };
  }

  private dates(): { voting_opens_at: string | null; voting_closes_at: string | null } {
    const v = this.form.getRawValue();
    return {
      voting_opens_at: toIsoDateTime(v.voting_opens_at_date, v.voting_opens_at_time),
      voting_closes_at: toIsoDateTime(v.voting_closes_at_date, v.voting_closes_at_time),
    };
  }

  private editCategories(edit: (rows: CopyCategory[]) => CopyCategory[]): void {
    this.categoryRows.update(edit);
    this.lineUpEdited.set(true);
  }

  private editSponsors(edit: (rows: CopySponsor[]) => CopySponsor[]): void {
    this.sponsorRows.update(edit);
    this.lineUpEdited.set(true);
  }

  private clearServerError(key: number): void {
    if (this.serverErrors().has(key)) this.serverErrors.update((all) => new Map([...all].filter(([k]) => k !== key)));
  }
}
