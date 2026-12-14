import { cn } from '@/shared/lib/cn';

type AdBannerFaceProps = {
  /** Paid creative still — preferred over brand logo. */
  creativeImageUrl?: string | null | undefined;
  /** Brand logo used when there is no creative image. */
  logoUrl?: string | null | undefined;
  title: string;
  brandName: string | null;
};

/** Banner creatives cover; square brand logos contain so they stay readable. */
export function AdBannerFace({ creativeImageUrl, logoUrl, title, brandName }: AdBannerFaceProps) {
  const creative = creativeImageUrl?.trim() || null;
  const logo = logoUrl?.trim() || null;
  const imageUrl = creative || logo;
  const isLogoFallback = !creative && Boolean(logo);

  if (imageUrl) {
    return (
      <div className="bg-media-ink flex h-full w-full items-center justify-center">
        <img
          src={imageUrl}
          alt=""
          className={cn('h-full w-full', isLogoFallback ? 'object-contain p-2' : 'object-cover')}
          draggable={false}
        />
      </div>
    );
  }

  return (
    <div className="from-brand-deep to-brand flex h-full w-full items-center justify-center bg-linear-to-r px-10">
      <p className="truncate text-center text-2xs font-bold tracking-wide text-white">
        {title || brandName || 'Offer'}
      </p>
    </div>
  );
}
