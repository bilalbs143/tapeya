import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';

import { BaseDialog, DialogBody, DialogDescription, DialogHeader, DialogTitle } from '@/shared/dialogs/BaseDialog';
import { cn } from '@/shared/lib/cn';
import { shareLink } from '@/shared/native/share';
import { isNativePlatform } from '@/shared/platform/platform';
import { Avatar } from '@/shared/ui/Avatar';
import { CheckIcon, ClipboardIcon, ShareIcon, WhatsAppIcon } from '@/shared/ui/icons';
import { toast } from '@/shared/ui/toast';

import { type AwardSharePayload, whatsAppShareUrl } from '../lib/awardShare';
import type { AwardTheme } from '../model/schemas';
import { AwardMedal } from './AwardMedal';
import { AwardSheen, AwardStage } from './AwardStage';

type Props = {
  payload: AwardSharePayload | null;
  theme: AwardTheme;
  /** Theme and category colours: the sheet renders outside the page, so it can't inherit them. */
  stageStyle: CSSProperties;
  onClose: () => void;
};

const TILE =
  'bg-surface-raised border-border-subtle hover:border-border focus-visible:outline-brand flex min-h-20 flex-1 flex-col items-center justify-center gap-1.5 rounded-card border px-2 text-2xs font-bold text-ink transition-[scale,border-color] duration-120 ease-standard active:scale-[.98] focus-visible:outline-2';

function canSystemShare(): boolean {
  return isNativePlatform() || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function TileIcon({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn('grid h-9 w-9 place-items-center rounded-full', className)}>{children}</span>;
}

/**
 * Share sheet for a show, category or nominee: preview, then WhatsApp (the channel cricket fans use
 * most), Copy Link, and the system share sheet where there is one.
 */
export function AwardShareSheet({ payload, theme, stageStyle, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  return (
    <BaseDialog
      open={payload != null}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false);
          onClose();
        }
      }}
    >
      {payload ? (
        <>
          <DialogHeader>
            <DialogTitle>{payload.heading}</DialogTitle>
            <DialogDescription>{payload.caption}</DialogDescription>
          </DialogHeader>
          <DialogBody className="gap-4 pb-6">
            <AwardStage theme={theme} style={stageStyle} beams className="rounded-card">
              <div className="flex items-center gap-3 px-4 pt-4 pb-5">
                {payload.avatarUrl ? (
                  <Avatar
                    src={payload.avatarUrl}
                    name={payload.avatarName}
                    size="xl"
                    className="ring-award-gold ring-2"
                  />
                ) : (
                  <AwardMedal size="sm" className="-mt-4" />
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="text-body-sm text-ink line-clamp-3 font-semibold">{payload.text}</p>
                  <p className="type-meta text-muted truncate">{payload.url}</p>
                </div>
              </div>
              <AwardSheen />
            </AwardStage>

            <div className="flex gap-2.5">
              <a href={whatsAppShareUrl(payload)} target="_blank" rel="noreferrer" className={TILE}>
                <TileIcon className="bg-positive/15 text-positive-2">
                  <WhatsAppIcon size="sm" />
                </TileIcon>
                WhatsApp
              </a>
              <button
                type="button"
                className={TILE}
                onClick={() =>
                  void copyText(payload.url).then((ok) => {
                    setCopied(ok);
                    if (!ok) toast({ title: "Couldn't Copy Link", description: payload.url, tone: 'error' });
                  })
                }
              >
                <TileIcon className={copied ? 'bg-positive text-white' : 'bg-brand/12 text-brand-text'}>
                  {copied ? <CheckIcon size="sm" /> : <ClipboardIcon size="sm" />}
                </TileIcon>
                {copied ? 'Copied' : 'Copy Link'}
              </button>
              {canSystemShare() ? (
                <button
                  type="button"
                  className={TILE}
                  onClick={() =>
                    void shareLink({ title: payload.heading, text: payload.text, url: payload.url }).then((r) => {
                      if (r === 'copied') setCopied(true);
                    })
                  }
                >
                  <TileIcon className="bg-award-gold/15 text-award-gold-text">
                    <ShareIcon size="sm" />
                  </TileIcon>
                  More
                </button>
              ) : null}
            </div>
            <p aria-live="polite" className="sr-only">
              {copied ? 'Link copied' : ''}
            </p>
          </DialogBody>
        </>
      ) : null}
    </BaseDialog>
  );
}
