import { ICON_SIZE_PX, iconA11yProps, iconStroke, type StrokeIconProps } from './Icon.types';

export function SearchIcon({ size = 'md', className, strokeWidth: strokeWidthProp, ...props }: StrokeIconProps) {
  const px = ICON_SIZE_PX[size];
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidthProp ?? iconStroke(size, 2)}
      strokeLinecap="round"
      className={className}
      {...iconA11yProps(props)}
    >
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </svg>
  );
}
