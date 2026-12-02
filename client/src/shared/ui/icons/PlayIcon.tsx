import { ICON_SIZE_PX, iconA11yProps, iconStroke, type StrokeIconProps } from './Icon.types';

export function PlayIcon({ size = 'md', className, strokeWidth: strokeWidthProp, ...props }: StrokeIconProps) {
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
      strokeLinejoin="round"
      className={className}
      {...iconA11yProps(props)}
    >
      <path d="M4 7a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path d="m15 10 5-3v10l-5-3z" />
    </svg>
  );
}
