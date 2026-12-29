import { useEffect, useEffectEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { APP_PATHS } from '@/shared/config/paths';
import {
  BaseDialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';

import type { CreateReelLocationState } from '../lib/createReelFlow';
import { REEL_UPLOAD_PROGRESS, reelUploadProgressStage } from '../lib/reelUploadProgress';
import {
  clearReelUploadSession,
  discardReelUpload,
  retryReelUpload,
  takeReelUploadDraft,
  useReelUploadSession,
} from '../lib/reelUploadSession';
import { reelRoutes } from '../routes';

function uploadCopy(status: string, stage: string, retryable: boolean, needsVideoChange: boolean) {
  if (status === 'error') {
    if (needsVideoChange && retryable) {
      return { title: "Couldn't Read Video", detail: 'Pick the video again from your gallery.' };
    }
    if (needsVideoChange) {
      return {
        title: 'Video Needs a Change',
        detail: 'Pick a different clip that meets the size and length limits.',
      };
    }
    if (!retryable) {
      return {
        title: "Couldn't Post Reel",
        detail: 'Something went wrong. Please try again later.',
      };
    }
    return { title: 'Upload Paused', detail: 'Your progress is saved — tap Try Again.' };
  }
  if (status === 'success') {
    return { title: 'Reel Posted', detail: 'Opening your reel…' };
  }
  if (stage === 'scanning') {
    return { title: 'Scanning Video', detail: 'Checking format, size, and length…' };
  }
  if (stage === 'preparing') {
    return { title: 'Preparing', detail: 'Getting things ready…' };
  }
  if (stage === 'finishing') {
    return { title: 'Finishing', detail: 'Almost there — keep the app open.' };
  }
  return { title: 'Uploading', detail: 'Keep the app open. One reel uploads at a time.' };
}

/** Blocking multipart reel upload progress. */
export function ReelUploadProgressDialog() {
  const navigate = useNavigate();
  const location = useLocation();
  const session = useReelUploadSession();
  const open = session.status !== 'idle';
  const isUploading = session.status === 'uploading';
  const isError = session.status === 'error';
  const isSuccess = session.status === 'success';
  const pct = Math.min(100, Math.max(0, Math.round(session.percent)));
  const copy = uploadCopy(session.status, session.stage, session.retryable, session.needsVideoChange);
  const stage = reelUploadProgressStage(session.stage, pct);
  const { scanEnd, prepareEnd, uploadEnd } = REEL_UPLOAD_PROGRESS;

  // Once per upload: `navigate` changes with every path, so depending on it reopened the reel
  // when the user moved on before the success state cleared.
  const openPostedReel = useEffectEvent((reelId: number) => {
    navigate(reelRoutes.detail(reelId), { replace: true });
  });

  useEffect(() => {
    if (session.status !== 'success' || !session.reelId) return;
    openPostedReel(session.reelId);
  }, [session.reelId, session.status]);

  function handleOpenChange(next: boolean) {
    if (next || isUploading) return;
    // Closing a failed upload = Discard; on success it only closes (the reel is posted).
    if (isError) discardReelUpload();
    else clearReelUploadSession();
  }

  function handleChangeVideo() {
    const draft = takeReelUploadDraft();
    discardReelUpload();
    const state: CreateReelLocationState | undefined = draft
      ? { caption: draft.caption, hashtags: draft.hashtags, restoreDraft: true }
      : undefined;
    navigate(APP_PATHS.createReel, {
      replace: location.pathname === APP_PATHS.createReel,
      state,
    });
  }

  return (
    <BaseDialog open={open} onOpenChange={handleOpenChange} showClose={isError}>
      {isError ? (
        <>
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <span className="bg-danger/18 text-danger grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-2xs font-bold">
                !
              </span>
              <div className="min-w-0 flex-1">
                <DialogTitle>{copy.title}</DialogTitle>
                <DialogDescription>{session.error ?? copy.detail}</DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <DialogFooter>
            {session.retryable && session.needsVideoChange ? (
              <>
                <Button variant="secondary" size="md" onClick={() => retryReelUpload()}>
                  Try Again
                </Button>
                <Button variant="primary" size="md" onClick={handleChangeVideo}>
                  Pick Again
                </Button>
              </>
            ) : session.retryable ? (
              <>
                <Button variant="secondary" size="md" onClick={() => discardReelUpload()}>
                  Discard
                </Button>
                <Button variant="primary" size="md" onClick={() => retryReelUpload()}>
                  Try Again
                </Button>
              </>
            ) : session.needsVideoChange ? (
              <>
                <Button variant="secondary" size="md" onClick={() => discardReelUpload()}>
                  Dismiss
                </Button>
                <Button variant="primary" size="md" onClick={handleChangeVideo}>
                  Change Video
                </Button>
              </>
            ) : (
              <Button variant="primary" size="md" onClick={() => discardReelUpload()}>
                Close
              </Button>
            )}
          </DialogFooter>
        </>
      ) : isSuccess ? (
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <span className="bg-positive/18 text-positive-2 grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-2xs font-bold">
              ✓
            </span>
            <div>
              <DialogTitle>{copy.title}</DialogTitle>
              <DialogDescription>{copy.detail}</DialogDescription>
            </div>
          </div>
        </DialogHeader>
      ) : (
        <>
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription className="sr-only">{copy.detail}</DialogDescription>
          </DialogHeader>
          <DialogBody className="gap-3.5">
            <div>
              <div className="bg-page-deep h-2 overflow-hidden rounded-full">
                <div
                  className="bg-brand h-full rounded-full transition-[width] duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="text-dim mt-2 flex font-mono text-3xs font-semibold tabular-nums">
                <span className="flex-1">{pct}%</span>
              </div>
            </div>
            <ol className="flex flex-col gap-2">
              <StageRow done={pct >= scanEnd} active={stage === 'scanning'} label="Scanning" />
              <StageRow done={pct >= prepareEnd} active={stage === 'preparing'} label="Preparing" />
              <StageRow done={pct >= uploadEnd} active={stage === 'uploading'} label="Uploading" />
              <StageRow done={pct >= 100} active={stage === 'finishing'} label="Finishing" />
            </ol>
            <p className="border-border-subtle text-muted rounded-icon border px-2.5 py-2 text-2xs leading-snug">
              {copy.detail}
            </p>
          </DialogBody>
        </>
      )}
    </BaseDialog>
  );
}

function StageRow({ done, active, label }: { done: boolean; active: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <span
        className={cn(
          'grid h-4 w-4 shrink-0 place-items-center rounded-full text-4xs font-bold',
          done
            ? 'bg-positive/20 text-positive-2'
            : active
              ? 'border-brand border-2'
              : 'border-border-subtle border-[1.5px]'
        )}
      >
        {done ? '✓' : null}
      </span>
      <span
        className={cn(
          'text-2xs',
          done ? 'font-semibold text-muted' : active ? 'font-bold text-ink' : 'font-semibold text-dim'
        )}
      >
        {label}
      </span>
    </li>
  );
}
