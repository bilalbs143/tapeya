import { ICON_SIZE_PX, iconA11yProps, iconStroke, type StrokeIconProps } from './Icon.types';

export function BoltIcon({ size = 'md', className, strokeWidth: strokeWidthProp, ...props }: StrokeIconProps) {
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
      <path d="M13 2 4 14h6l-1 8 9-12h-6z" />
    </svg>
  );
}
