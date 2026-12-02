import {
  APP_STORE_NAME,
  openExternalStoreUrl,
  PLAY_STORE_NAME,
  resolveDownloadLinksForUserAgent,
} from '@/shared/native/storeLinks';
import { Button } from '@/shared/ui/Button';

import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './BaseDialog';

export type DownloadAppDialogProps = {
  appStoreUrl?: string | undefined;
  playStoreUrl?: string | undefined;
};

/** “Get the app” sheet — one store CTA (UA-matched when possible). */
export function DownloadAppDialog({ appStoreUrl = '', playStoreUrl = '' }: DownloadAppDialogProps) {
  const resolved = resolveDownloadLinksForUserAgent({
    appStoreUrl: appStoreUrl.trim(),
    playStoreUrl: playStoreUrl.trim(),
  });
  const storeUrl = resolved.appStoreUrl || resolved.playStoreUrl;
  const storeName = resolved.appStoreUrl ? APP_STORE_NAME : PLAY_STORE_NAME;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Get the Tapeya App</DialogTitle>
        <DialogDescription>Live streams, scoring, shop, and notifications work better in the app.</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button type="button" className="w-full" disabled={!storeUrl} onClick={() => openExternalStoreUrl(storeUrl)}>
          Open in {storeName}
        </Button>
      </DialogFooter>
    </>
  );
}
