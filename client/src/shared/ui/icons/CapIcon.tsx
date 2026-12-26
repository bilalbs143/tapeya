import { ICON_SIZE_PX, iconA11yProps, iconStroke, type StrokeIconProps } from './Icon.types';

/** Cricket cap — captains. */
export function CapIcon({ size = 'md', className, strokeWidth: strokeWidthProp, ...props }: StrokeIconProps) {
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
      <path d="M4 14.5C4 9.8 7.5 6.5 12 6.5s7.2 3.1 7.2 7.6" />
      <path d="M4 14.5c4.6-1.9 10.6-2 15.2-.4l2.3 2.6c-1.6 1.1-3.4 1.2-5.4.7-3.6-.8-7-.8-10.3.2C4.6 17.9 4 16.6 4 14.5ZM12 6.5V5" />
    </svg>
  );
}
