import { ICON_SIZE_PX, iconA11yProps, iconStroke, type StrokeIconProps } from './Icon.types';

/** Seam and stitches — bowling. (`BallIcon` is the scoring glyph.) */
export function CricketBallIcon({ size = 'md', className, strokeWidth: strokeWidthProp, ...props }: StrokeIconProps) {
  const px = ICON_SIZE_PX[size];
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidthProp ?? iconStroke(size, 1.9)}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...iconA11yProps(props)}
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9 4.2c3.2 4.6 3.2 11 0 15.6M13.5 3.7c3 5 3 11.6 0 16.6" />
      <path d="M6.2 8.7h1.3M6.9 12h1.3M6.2 15.3h1.3M17.7 8.7h1.3M18 12h1.3M17.7 15.3h1.3" />
    </svg>
  );
}
