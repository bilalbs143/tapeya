import { takePickProblem } from '@/shared/native/filePicker';

import { checkFile, type FileProblem, type FileRule, withKnownType } from './fileRules';
import { isFileReadable } from './isFileReadable';

/** No files and no problem: the user closed the picker. */
export type PickResult = { files: File[]; problem: FileProblem | null };

const CANCELLED: PickResult = { files: [], problem: null };

const PROBLEMS = {
  unreadable: 'We could not read this file from your phone. Pick it again, or save it to your gallery first.',
  camera_denied: 'Tapeya may not use the camera. Allow it in your phone’s settings, or pick from your gallery.',
  no_app: 'Your phone has no app for this. Pick from your gallery instead.',
};

/** Ends the pick that is still open, if any. */
let dropOpenPick: (() => void) | null = null;

/**
 * The only way to get a file from the user. Call it from a tap, or right after one: browsers refuse to open a picker later.
 *
 * The files come back checked against `rule`, readable, and backed by a file on disk, so a large video costs no
 * memory. One bad file refuses the whole pick. Starting a new pick cancels the one before.
 *
 * The phone side is `FilePickerPlugin.kt` on Android and WebKit's own picker on iPhone: see docs/FILE_UPLOADS.md.
 */
export async function pickFiles(rule: FileRule): Promise<PickResult> {
  const picked = await openPicker(rule);
  if (!picked) return CANCELLED;
  if (!picked.length) {
    const code = await takePickProblem();
    return code ? { files: [], problem: { code, message: PROBLEMS[code] } } : CANCELLED;
  }

  const files = picked.map(withKnownType);
  for (const file of files) {
    const problem = checkFile(file, rule);
    if (problem) return { files: [], problem };
  }
  for (const file of files) {
    if (!(await isFileReadable(file))) {
      return { files: [], problem: { code: 'unreadable', message: PROBLEMS.unreadable } };
    }
  }
  return { files, problem: null };
}

/** `null` when another pick took over, empty when the user picked nothing. */
function openPicker({ types, multiple }: FileRule): Promise<File[] | null> {
  dropOpenPick?.();
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = types.join(',');
    input.multiple = multiple ?? false;
    input.hidden = true;

    const finish = (files: File[] | null) => {
      input.remove();
      dropOpenPick = null;
      resolve(files);
    };
    dropOpenPick = () => finish(null);
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])), { once: true });
    input.addEventListener('cancel', () => finish([]), { once: true });

    // In the page, or iOS may forget the input while its picker is open.
    document.body.append(input);
    input.click();
  });
}
