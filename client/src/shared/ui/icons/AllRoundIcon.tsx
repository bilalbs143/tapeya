import { ICON_SIZE_PX, iconA11yProps, iconStroke, type StrokeIconProps } from './Icon.types';

/** Bat beside ball — all-rounders. */
export function AllRoundIcon({ size = 'md', className, strokeWidth: strokeWidthProp, ...props }: StrokeIconProps) {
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
      <path d="M7 2.5V7M4.5 7h5v11.5a2.5 2.5 0 0 1-5 0Z" />
      <circle cx="16.8" cy="15.8" r="4.7" />
      <path d="M15.4 11.5c1.5 2.7 1.5 5.9 0 8.6" />
    </svg>
  );
}
