import type { ReactNode, RefObject } from 'react';

import { cn } from '@/shared/lib/cn';

import { SponsoredLabel } from './SponsoredLabel';

type AdVideoWallProps = {
  videoRef: RefObject<HTMLVideoElement | null>;
  isVideo: boolean;
  failed: boolean;
  hasStarted: boolean;
  muted: boolean;
  stillUrl: string | null;
  title: string;
  disclosureLabel: string;
  onPlaying: () => void;
  onEnded?: (() => void) | undefined;
  onError?: (() => void) | undefined;
  className?: string | undefined;
  children?: ReactNode;
};

/**
 * Presentational full-bleed ad wall — poster underneath, video on top once started.
 * Callers add Skip / Mute / CTA / loop controls as children.
 */
export function AdVideoWall({
  videoRef,
  isVideo,
  failed,
  hasStarted,
  muted,
  stillUrl,
  title,
  disclosureLabel,
  onPlaying,
  onEnded,
  onError,
  className,
  children,
}: AdVideoWallProps) {
  return (
    <div
      role="region"
      aria-label={`${disclosureLabel}: ${title}`}
      className={cn('pointer-events-auto absolute inset-0 z-40 overflow-hidden bg-black', className)}
    >
      {stillUrl ? (
        <img
          src={stillUrl}
          alt=""
          className={cn(
            'absolute inset-0 h-full w-full object-contain',
            isVideo && !failed && hasStarted ? 'pointer-events-none opacity-0' : 'opacity-100'
          )}
          draggable={false}
        />
      ) : null}

      {isVideo && !failed ? (
        // Creative mid-rolls rarely ship captions.
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video
          ref={videoRef}
          className={cn('absolute inset-0 h-full w-full object-contain', hasStarted ? 'opacity-100' : 'opacity-0')}
          playsInline
          muted={muted}
          poster={stillUrl ?? undefined}
          onPlaying={onPlaying}
          onEnded={onEnded}
          onError={onError}
        />
      ) : null}

      {!stillUrl && (!isVideo || failed) ? (
        <div className="absolute inset-0 grid place-items-center px-6 text-center">
          <div>
            <SponsoredLabel className="mb-2" />
            <p className="text-body-sm font-bold text-white">{title}</p>
          </div>
        </div>
      ) : null}

      {children}
    </div>
  );
}
