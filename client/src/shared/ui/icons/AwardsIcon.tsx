import type { ComponentProps } from 'react';

import { DrawerIcon } from './DrawerIcon';

/** Medal — Fan Awards, in the desktop nav, on Home and as a category icon. */
export function AwardsIcon(props: Omit<ComponentProps<typeof DrawerIcon>, 'children'>) {
  return (
    <DrawerIcon {...props}>
      <circle cx="12" cy="9" r="5.5" />
      <circle cx="12" cy="9" r="2" />
      <path d="M8.6 13.4 7 21l5-2.6 5 2.6-1.6-7.6" />
    </DrawerIcon>
  );
}
