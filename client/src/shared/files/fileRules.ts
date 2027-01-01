/** What a screen accepts. Every pick is checked against one, see `pickFiles`. */
export type FileRule = {
  /** MIME types the server takes, `video/*` style wildcards included. */
  types: readonly string[];
  /** The same in words, for the message: "JPG, PNG or WebP". */
  label: string;
  /** Leave out when the limit is checked later (reels read theirs from the server). */
  maxMb?: number | undefined;
  multiple?: boolean | undefined;
};

export type FileProblemCode = 'wrong_type' | 'too_large' | 'empty' | 'unreadable' | 'camera_denied' | 'no_app';
export type FileProblem = { code: FileProblemCode; message: string };

const PHOTO = { types: ['image/jpeg', 'image/png', 'image/webp'], label: 'JPG, PNG or WebP' } as const;

/** Keep the limits in step with the server rules named next to them. */
export const FILE_RULES = {
  /** `UpdateProfileRequest`, `UserMediaController` (match and interest pictures), broadcast thumbnail. */
  photo: { ...PHOTO, maxMb: 5 },
  /** `UserMediaController` product images. */
  productPhotos: { ...PHOTO, maxMb: 5, multiple: true },
  /** `StoreBrandRequest`, `StoreCategoryRequest`. */
  shopImage: { ...PHOTO, maxMb: 2 },
  /** `UserMediaController` team logo. */
  teamLogo: { types: [...PHOTO.types, 'image/gif'], label: 'JPG, PNG, WebP or GIF', maxMb: 5 },
  /** `StoreComposePostRequest`. */
  postPhoto: { types: [...PHOTO.types, 'image/gif'], label: 'JPG, PNG, WebP or GIF', maxMb: 10 },
  /** `StoreSupportMessageRequest`. */
  supportAttachment: {
    types: [...PHOTO.types, 'image/gif', 'application/pdf'],
    label: 'JPG, PNG, GIF, WebP or PDF',
    maxMb: 5,
  },
  /** `UserMediaController` interest documents. */
  document: { types: [...PHOTO.types, 'application/pdf'], label: 'JPG, PNG, WebP or PDF', maxMb: 10 },
} as const satisfies Record<string, FileRule>;

const TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  m4v: 'video/x-m4v',
  mov: 'video/quicktime',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
  '3gpp': 'video/3gpp',
};

/** Some phones hand files over without a type, or with a made-up one. The bytes stay on disk: nothing is copied. */
export function withKnownType(file: File): File {
  const given = file.type.toLowerCase();
  let type = given === 'image/jpg' ? 'image/jpeg' : given;
  if (!type || type === 'application/octet-stream') {
    type = TYPE_BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? type;
  }
  return type === file.type ? file : new File([file], file.name, { type, lastModified: file.lastModified });
}

export function checkFile(file: File, rule: FileRule): FileProblem | null {
  const allowed = rule.types.some((type) =>
    type.endsWith('/*') ? file.type.startsWith(type.slice(0, -1)) : file.type === type
  );
  if (!allowed) return { code: 'wrong_type', message: `Use ${rule.label}.` };
  if (file.size === 0) return { code: 'empty', message: 'This file is empty. Pick another one.' };
  if (rule.maxMb && file.size > rule.maxMb * 1024 * 1024) {
    return { code: 'too_large', message: `Max size is ${rule.maxMb} MB.` };
  }
  return null;
}
