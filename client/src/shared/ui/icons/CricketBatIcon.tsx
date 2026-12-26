import { ICON_SIZE_PX, iconA11yProps, iconStroke, type StrokeIconProps } from './Icon.types';

/** Bat and ball — batting. (`BatIcon` is the crease glyph used in scoring.) */
export function CricketBatIcon({ size = 'md', className, strokeWidth: strokeWidthProp, ...props }: StrokeIconProps) {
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
      <path d="m20.5 3.5-4.8 4.8M17 10.5 8.6 18.9a2.6 2.6 0 0 1-3.7 0 2.6 2.6 0 0 1 0-3.7L13.3 6.8Z" />
      <circle cx="18.5" cy="18.5" r="2" />
    </svg>
  );
}
