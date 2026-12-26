import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { toHttpParams } from 'src/app/shared/functions/http-params.function';
import type { ListParams } from 'src/app/shared/functions/list-params.function';

import { MessageService } from './message.service';

/** Show lifecycle (API `AwardShowStatusEnum`). */
export type AwardShowStatus = 'draft' | 'published' | 'voting_open' | 'voting_closed' | 'announced' | 'archived';

/** How a category picks its winner (API `AwardDecisionModeEnum`). */
export type AwardDecisionMode = 'fan_vote' | 'curated';

/** Block types the app renders on the show page (API `AwardSectionTypeEnum`). */
export type AwardSectionType = 'hero' | 'timeline' | 'categories' | 'sponsors' | 'rich_text';

export type AwardThemeKey = 'primary' | 'secondary' | 'background' | 'text';

export type AwardTheme = Partial<Record<AwardThemeKey, string | null>>;

export interface AwardSectionProps {
  title?: string | null;
  body?: string | null;
  [key: string]: unknown;
}

export interface AwardSection {
  id: string;
  type: AwardSectionType | string;
  props: AwardSectionProps;
}

export interface AwardNominee {
  id: number;
  user_id: number | null;
  display_name: string;
  avatar_url: string | null;
  nickname: string | null;
  user_deleted: boolean;
  sort_order: number;
  opted_out_at: string | null;
  vote_count: number | null;
  rank: number | null;
  is_winner: boolean;
}

/** Icon staff picked for a category (API `AwardCategoryIconEnum`). */
export type AwardCategoryIcon =
  'bat' | 'ball' | 'stumps' | 'glove' | 'all_round' | 'cap' | 'six' | 'trophy' | 'star' | 'medal' | 'crown' | 'bolt' | 'custom';

export interface AwardCategory {
  id: number;
  title: string;
  description: string | null;
  /** Overrides the show's stage artwork for this category; null uses the show's. */
  stage_artwork_url: string | null;
  /** Null: the app picks one from the title. */
  icon: AwardCategoryIcon | null;
  /** The drawing of a `custom` icon. */
  icon_svg: string | null;
  /** #RRGGBB. Null: the app gives one by position in the show. */
  color: string | null;
  decision_mode: AwardDecisionMode;
  sort_order: number;
  revealed_at: string | null;
  nominees: AwardNominee[];
}

export interface AwardSponsor {
  id: number;
  category_id: number | null;
  name: string;
  logo_url: string | null;
  url: string | null;
  sort_order: number;
}

export interface AwardShowRules {
  can_edit_content: boolean;
  can_reorder: boolean;
  can_add_fan_vote_category: boolean;
  can_add_curated_category: boolean;
  can_change_decision_mode: boolean;
  can_toggle_opt_out: boolean;
  can_delete: boolean;
}

/** List row (`GET award-shows`) — no categories, carries `categories_count`. */
export interface AwardShowRow {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  cover_url: string | null;
  /** Background art tinted into the app's award stage; a category may override it. */
  stage_artwork_url: string | null;
  theme: AwardTheme;
  status: AwardShowStatus;
  status_label: string;
  voting_opens_at: string | null;
  voting_closes_at: string | null;
  announced_at: string | null;
  sections: AwardSection[];
  ceremony_enabled: boolean;
  hub_priority: number;
  categories_count?: number;
  created_at?: string;
  updated_at?: string;
}

/** Full show (`GET award-shows/{id}` and every admin write). */
export interface AwardShowDetail extends AwardShowRow {
  categories: AwardCategory[];
  sponsors: AwardSponsor[];
  available_transitions: AwardShowStatus[];
  rules: AwardShowRules;
}

export interface AwardShowListResponse {
  data: AwardShowRow[];
  meta?: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number;
    to: number;
  };
  links?: Record<string, string | null>;
}

export interface AwardTallyNominee {
  nominee_id: number;
  user_id: number | null;
  display_name: string;
  avatar_url: string | null;
  votes: number;
  voters: number;
  rank: number | null;
  opted_out: boolean;
  is_winner: boolean;
}

export interface AwardTallyCategory {
  category_id: number;
  title: string;
  decision_mode: AwardDecisionMode;
  total_votes: number;
  is_tie: boolean;
  suggested_winner_ids: number[];
  warnings: string[];
  nominees: AwardTallyNominee[];
}

export interface AwardTallies {
  show_id: number;
  status: AwardShowStatus;
  categories: AwardTallyCategory[];
}

export interface AwardShowPayload {
  name?: string;
  slug?: string | null;
  description?: string | null;
  theme?: AwardTheme | null;
  voting_opens_at?: string | null;
  voting_closes_at?: string | null;
  ceremony_enabled?: boolean;
  hub_priority?: number;
  sections?: AwardSection[] | null;
}

/** The whole new show, as edited on the duplicate page. `source_id` is what a row was copied from. */
export interface AwardDuplicatePayload {
  name: string;
  description: string | null;
  voting_opens_at: string | null;
  voting_closes_at: string | null;
  ceremony_enabled: boolean;
  hub_priority: number;
  copy_theme: boolean;
  copy_sections: boolean;
  copy_cover: boolean;
  copy_stage_artwork: boolean;
  categories: {
    source_id: number | null;
    title: string;
    description: string | null;
    icon: AwardCategoryIcon | null;
    icon_svg: string | null;
    color: string | null;
    decision_mode: AwardDecisionMode;
    copy_stage_artwork: boolean;
    user_ids: number[];
  }[];
  sponsors: {
    source_id: number | null;
    name: string;
    url: string | null;
    /** Position in `categories`; null = the whole show. */
    category_index: number | null;
    copy_logo: boolean;
  }[];
}

/** The new show. Its categories and sponsors come back in the order they were sent. */
export type AwardDuplicateResult = AwardShowDetail & {
  /** Images that could not be copied, e.g. "Cover image". */
  failed_images: string[];
};

/** The show after adding a category or sponsor, and the id of the one added. */
export type AwardCreatedDetail = AwardShowDetail & { created_id: number };

export interface AwardCategoryPayload {
  title?: string;
  description?: string | null;
  icon?: AwardCategoryIcon | null;
  icon_svg?: string | null;
  color?: string | null;
  decision_mode?: AwardDecisionMode;
}

export interface AwardSponsorPayload {
  name?: string;
  url?: string | null;
  category_id?: number | null;
}

/** Map of category id → winning nominee ids (announce only). */
export type AwardWinnersPayload = Record<string, number[]>;

type DetailResponse = { data: AwardShowDetail };

/** Action-bar copy for each target status. */
export const AWARD_TRANSITION_LABELS: Record<AwardShowStatus, string> = {
  draft: 'Draft',
  published: 'Publish',
  voting_open: 'Open Voting',
  voting_closed: 'Close Voting',
  announced: 'Announce',
  archived: 'Archive',
};

export const AWARD_DECISION_MODE_LABELS: Record<AwardDecisionMode, string> = {
  fan_vote: 'Fan Vote',
  curated: 'Panel Pick',
};

export const AWARD_THEME_KEYS: AwardThemeKey[] = ['primary', 'secondary', 'background', 'text'];

/**
 * Surface a Fan Awards rule violation. The global error interceptor deliberately skips 422
 * (it belongs on form fields), but award rule violations come back as `{ message }` with no
 * field errors — so toast them here. Other statuses are already toasted by the interceptor.
 */
export function toastAwardError(messageService: MessageService, error: unknown, fallback = 'Action Failed.'): void {
  if (!(error instanceof HttpErrorResponse) || error.status !== 422) {
    return;
  }
  const body = error.error as { message?: string; errors?: Record<string, unknown> } | null | undefined;
  const fieldMessages = body?.errors ? messageService.formatValidationErrors({ errors: body.errors }) : [];
  messageService.error(fieldMessages.length ? fieldMessages.join('\n') : (body?.message ?? fallback));
}

@Injectable({ providedIn: 'root' })
export class AwardShowService {
  private readonly http = inject(HttpClient);
  private readonly messageService = inject(MessageService);
  private readonly baseUrl = 'v1/admin/award-shows';
  private readonly adminUrl = 'v1/admin';

  // ── Shows ────────────────────────────────────────────────────────────────

  public getList(params: Partial<ListParams> & Record<string, unknown> = {}): Observable<AwardShowListResponse> {
    return this.http.get<AwardShowListResponse>(this.baseUrl, { params: toHttpParams(params) });
  }

  public getById(id: number): Observable<DetailResponse> {
    return this.http.get<DetailResponse>(`${this.baseUrl}/${id}`);
  }

  public create(payload: AwardShowPayload): Observable<DetailResponse> {
    return this.http.post<DetailResponse>(this.baseUrl, payload).pipe(tap(() => this.messageService.success('Show Created.')));
  }

  public update(id: number, payload: AwardShowPayload): Observable<DetailResponse> {
    return this.http
      .patch<DetailResponse>(`${this.baseUrl}/${id}`, payload)
      .pipe(tap(() => this.messageService.success('Show Updated.')));
  }

  public delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`).pipe(tap(() => this.messageService.success('Show Deleted.')));
  }

  public duplicate(id: number, payload: AwardDuplicatePayload): Observable<{ data: AwardDuplicateResult }> {
    return this.http.post<{ data: AwardDuplicateResult }>(`${this.baseUrl}/${id}/duplicate`, payload);
  }

  public transition(id: number, status: AwardShowStatus, winners?: AwardWinnersPayload): Observable<DetailResponse> {
    const body: { status: AwardShowStatus; winners?: AwardWinnersPayload } = { status };
    if (winners) body.winners = winners;
    return this.http
      .post<DetailResponse>(`${this.baseUrl}/${id}/transition`, body)
      .pipe(tap((res) => this.messageService.success(`Show Is Now ${res.data.status_label}.`)));
  }

  public tallies(id: number): Observable<{ data: AwardTallies }> {
    return this.http.get<{ data: AwardTallies }>(`${this.baseUrl}/${id}/tallies`);
  }

  public revealNext(id: number): Observable<DetailResponse> {
    return this.http
      .post<DetailResponse>(`${this.baseUrl}/${id}/reveal-next`, {})
      .pipe(tap(() => this.messageService.success('Category Revealed.')));
  }

  // ── Categories ───────────────────────────────────────────────────────────

  public createCategory(showId: number, payload: AwardCategoryPayload): Observable<{ data: AwardCreatedDetail }> {
    return this.http
      .post<{ data: AwardCreatedDetail }>(`${this.baseUrl}/${showId}/categories`, payload)
      .pipe(tap(() => this.messageService.success('Category Added.')));
  }

  public updateCategory(categoryId: number, payload: AwardCategoryPayload): Observable<DetailResponse> {
    return this.http
      .patch<DetailResponse>(`${this.adminUrl}/award-categories/${categoryId}`, payload)
      .pipe(tap(() => this.messageService.success('Category Updated.')));
  }

  public deleteCategory(categoryId: number): Observable<DetailResponse> {
    return this.http
      .delete<DetailResponse>(`${this.adminUrl}/award-categories/${categoryId}`)
      .pipe(tap(() => this.messageService.success('Category Deleted.')));
  }

  public reorderCategories(showId: number, ids: number[]): Observable<DetailResponse> {
    return this.http.put<DetailResponse>(`${this.baseUrl}/${showId}/categories/order`, { ids });
  }

  // ── Nominees ─────────────────────────────────────────────────────────────

  public addNominee(categoryId: number, userId: number): Observable<DetailResponse> {
    return this.http
      .post<DetailResponse>(`${this.adminUrl}/award-categories/${categoryId}/nominees`, { user_id: userId })
      .pipe(tap(() => this.messageService.success('Nominee Added.')));
  }

  public reorderNominees(categoryId: number, ids: number[]): Observable<DetailResponse> {
    return this.http.put<DetailResponse>(`${this.adminUrl}/award-categories/${categoryId}/nominees/order`, { ids });
  }

  public setNomineeOptOut(nomineeId: number, optedOut: boolean): Observable<DetailResponse> {
    return this.http
      .patch<DetailResponse>(`${this.adminUrl}/award-nominees/${nomineeId}`, { opted_out: optedOut })
      .pipe(tap(() => this.messageService.success(optedOut ? 'Nominee Opted Out.' : 'Nominee Restored.')));
  }

  public removeNominee(nomineeId: number): Observable<DetailResponse> {
    return this.http
      .delete<DetailResponse>(`${this.adminUrl}/award-nominees/${nomineeId}`)
      .pipe(tap(() => this.messageService.success('Nominee Removed.')));
  }

  // ── Sponsors ─────────────────────────────────────────────────────────────

  public createSponsor(showId: number, payload: AwardSponsorPayload): Observable<{ data: AwardCreatedDetail }> {
    return this.http
      .post<{ data: AwardCreatedDetail }>(`${this.baseUrl}/${showId}/sponsors`, payload)
      .pipe(tap(() => this.messageService.success('Sponsor Added.')));
  }

  public updateSponsor(sponsorId: number, payload: AwardSponsorPayload): Observable<DetailResponse> {
    return this.http
      .patch<DetailResponse>(`${this.adminUrl}/award-sponsors/${sponsorId}`, payload)
      .pipe(tap(() => this.messageService.success('Sponsor Updated.')));
  }

  public deleteSponsor(sponsorId: number): Observable<DetailResponse> {
    return this.http
      .delete<DetailResponse>(`${this.adminUrl}/award-sponsors/${sponsorId}`)
      .pipe(tap(() => this.messageService.success('Sponsor Deleted.')));
  }

  public reorderSponsors(showId: number, ids: number[]): Observable<DetailResponse> {
    return this.http.put<DetailResponse>(`${this.baseUrl}/${showId}/sponsors/order`, { ids });
  }
}
