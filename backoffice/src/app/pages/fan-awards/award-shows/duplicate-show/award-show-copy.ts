import { AUTOMATIC_ICON, type AwardIconValue, iconPayload } from '../award-icon/award-icons';

import type {
  AwardCategory,
  AwardDecisionMode,
  AwardDuplicatePayload,
  AwardShowDetail,
  AwardSponsor,
} from 'src/app/services/award-show.service';
import type { FileUploadValue } from 'src/app/shared/components/file-upload/file-upload.component';

/** The editable line-up of a show being duplicated. Nothing here is saved until the show is created. */
export interface CopyNominee {
  userId: number;
  name: string;
  nickname: string | null;
  avatarUrl: string | null;
}

export interface CopyCategory {
  /** Stable within the page; new rows have no database id yet. */
  key: number;
  /** The category it was copied from; null for one added here. */
  sourceId: number | null;
  title: string;
  description: string;
  mode: AwardDecisionMode;
  icon: AwardIconValue;
  color: string | null;
  artwork: FileUploadValue | null;
  nominees: CopyNominee[];
  /** Not in the new show, but keeps its place so it can be restored there. */
  leftOut: boolean;
}

export interface CopySponsor {
  key: number;
  sourceId: number | null;
  name: string;
  url: string;
  /** Null = the whole show. Kept when its category is left out, so restoring the category restores this. */
  categoryKey: number | null;
  logo: FileUploadValue | null;
  leftOut: boolean;
}

/** The API's limits (AwardDuplicateRequest). */
export const MAX_ROWS = 100;
export const MAX_NOMINEES = 200;

export const URL_PATTERN = /^https?:\/\/\S+$/i;

let nextKey = 1;

const keepImage = (url: string | null): FileUploadValue | null => (url ? { files: [], existingUrls: [url] } : null);

/** Whether the source's image is still wanted (not removed or replaced). */
export const keepsImage = (value: FileUploadValue | null): boolean => !!value?.existingUrls.length && !value.files.length;

/** Nominees worth bringing over: players who opted out or whose account is gone stay behind. */
export function copyableNominees(category: AwardCategory): CopyNominee[] {
  return category.nominees.flatMap((n) =>
    n.user_id === null || n.user_deleted || n.opted_out_at
      ? []
      : [{ userId: n.user_id, name: n.display_name, nickname: n.nickname, avatarUrl: n.avatar_url }]
  );
}

export function newCategory(): CopyCategory {
  return {
    key: nextKey++,
    sourceId: null,
    title: '',
    description: '',
    mode: 'fan_vote',
    icon: AUTOMATIC_ICON,
    color: null,
    artwork: null,
    nominees: [],
    leftOut: false,
  };
}

export function newSponsor(): CopySponsor {
  return { key: nextKey++, sourceId: null, name: '', url: '', categoryKey: null, logo: null, leftOut: false };
}

export function copyLineUp(source: AwardShowDetail): { categories: CopyCategory[]; sponsors: CopySponsor[] } {
  const categories = source.categories.map((c) => ({
    ...newCategory(),
    sourceId: c.id,
    title: c.title,
    description: c.description ?? '',
    mode: c.decision_mode,
    icon: { icon: c.icon, svg: c.icon_svg },
    color: c.color,
    artwork: keepImage(c.stage_artwork_url),
    nominees: copyableNominees(c),
  }));
  const keyOf = (id: number | null) => categories.find((c) => c.sourceId === id)?.key ?? null;
  const sponsors = source.sponsors.map((s: AwardSponsor) => ({
    ...newSponsor(),
    sourceId: s.id,
    name: s.name,
    url: s.url ?? '',
    categoryKey: s.category_id === null ? null : keyOf(s.category_id),
    logo: keepImage(s.logo_url),
  }));
  return { categories, sponsors };
}

/** Adds players who aren't in the list yet. */
export function mergeNominees(current: CopyNominee[], added: CopyNominee[]): CopyNominee[] {
  const known = new Set(current.map((n) => n.userId));
  return [...current, ...added.filter((n) => !known.has(n.userId))];
}

export function lineUpPayload(
  categories: CopyCategory[],
  sponsors: CopySponsor[]
): Pick<AwardDuplicatePayload, 'categories' | 'sponsors'> {
  return {
    categories: categories.map((c) => ({
      source_id: c.sourceId,
      title: c.title.trim(),
      description: c.description.trim() || null,
      ...iconPayload(c.icon),
      color: c.color,
      decision_mode: c.mode,
      copy_stage_artwork: keepsImage(c.artwork),
      user_ids: c.nominees.map((n) => n.userId),
    })),
    sponsors: sponsors.map((s) => {
      const index = categories.findIndex((c) => c.key === s.categoryKey);
      return {
        source_id: s.sourceId,
        name: s.name.trim(),
        url: s.url.trim() || null,
        category_index: index < 0 ? null : index,
        copy_logo: keepsImage(s.logo),
      };
    }),
  };
}

export const categoryProblem = (c: CopyCategory): string | null =>
  !c.title.trim()
    ? 'Title Is Required.'
    : c.nominees.length > MAX_NOMINEES
      ? `A Category Can Have at Most ${MAX_NOMINEES} Nominees.`
      : null;

export const sponsorProblem = (s: CopySponsor): string | null =>
  !s.name.trim()
    ? 'Name Is Required.'
    : s.url.trim() && !URL_PATTERN.test(s.url.trim())
      ? 'Link Must Start With http:// or https://.'
      : null;

/** Swaps a row with the next one shown in that direction, stepping over left-out rows. */
export function moveByKey<T extends { key: number; leftOut: boolean }>(rows: T[], key: number, delta: 1 | -1): T[] {
  const shown = rows.filter((r) => !r.leftOut);
  const at = shown.findIndex((r) => r.key === key);
  const row = shown[at];
  const other = shown[at + delta];
  return row && other ? rows.map((r) => (r === row ? other : r === other ? row : r)) : rows;
}
