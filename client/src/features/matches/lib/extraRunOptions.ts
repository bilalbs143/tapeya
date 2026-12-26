/** Runs on top of the penalty (0–6), shared by the wide / no-ball / overthrow sheets. */

export const EXTRA_RUN_OPTIONS = [0, 1, 2, 3, 4, 5, 6] as const;

/** A bye or leg bye is always at least one run. */
export const BYE_RUN_OPTIONS = [1, 2, 3, 4, 5, 6] as const;

export type ExtraRunOption = (typeof EXTRA_RUN_OPTIONS)[number];
