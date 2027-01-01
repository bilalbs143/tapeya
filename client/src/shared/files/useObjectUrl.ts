import { useEffect, useMemo } from 'react';

/** `blob:` URLs to preview picked files with, freed when the files change or the screen closes. */
export function useObjectUrls(files: readonly Blob[]): string[] {
  const urls = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls]);
  return urls;
}

export function useObjectUrl(file: Blob | null): string | null {
  const files = useMemo(() => (file ? [file] : []), [file]);
  return useObjectUrls(files)[0] ?? null;
}
