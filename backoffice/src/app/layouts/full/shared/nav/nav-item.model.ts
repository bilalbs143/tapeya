export interface NavItem {
  displayName?: string;
  disabled?: boolean;
  external?: boolean;
  twoLines?: boolean;
  chip?: boolean;
  iconName?: string;
  navCap?: string;
  chipContent?: string;
  chipClass?: string;
  subtext?: string;
  route?: string;
  /**
   * Also active on pages under `route` (e.g. a list's detail pages). Opt-in: most routes nest
   * unrelated pages (`/dashboard` vs `/dashboard/analytics`).
   */
  matchSubroutes?: boolean;
  children?: NavItem[];
  ddType?: string;
}
