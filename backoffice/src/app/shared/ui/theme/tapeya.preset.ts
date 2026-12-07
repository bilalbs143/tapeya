import { definePreset, palette } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

import { singleEndedSurfaceTokens } from './single-ended-surface';

/**
 * Single PrimeNG preset for Tapeya backoffice.
 *
 * Brand mapping only: Aura defaults own sizing/radius/chrome. We:
 *  1. Point `surface.*` at `var(--n-*)` (roles flip under `html.dark-theme`).
 *  2. Replace Aura's `light-dark(...)` formField/content/text/list refs with
 *     single-ended `{surface.N}` tokens — otherwise dark mode double-flips.
 *  3. Wire primary to live `--accent*` CSS vars.
 *
 * Do not reintroduce per-component size/padding/radius overrides here —
 * retune via tokens or Aura when needed.
 *
 * `colorScheme.light/dark` surface copies are omitted: `--n-*` already flips
 * with `.dark-theme`, so duplicating the scale adds nothing. For the same
 * reason every Aura `light-dark({surface.N}, …)` token is collapsed to its light
 * side (see `single-ended-surface.ts`) — otherwise dark mode double-flips.
 */
const accentScale = palette('#0d6a57');

const surfaceScale = {
  0: 'var(--n-00)',
  50: 'var(--n-05)',
  100: 'var(--n-10)',
  200: 'var(--n-20)',
  300: 'var(--n-30)',
  400: 'var(--n-45)',
  500: 'var(--n-60)',
  600: 'var(--n-70)',
  700: 'var(--n-80)',
  800: 'var(--n-90)',
  900: 'var(--n-90)',
  950: 'var(--n-90)',
} as const;

/** Aura neutrals made single-ended — our `--n-*` scale does the flipping. */
const auraSingleEnded = {
  semantic: singleEndedSurfaceTokens(Aura.semantic),
  components: singleEndedSurfaceTokens(Aura.components),
};

export const TapeyaPreset = definePreset(Aura, auraSingleEnded, {
  semantic: {
    // One body size for app text and every Prime control (was 14px vs 13.5px).
    // Controls size from --h-md via formField.paddingY below.
    typography: {
      fontSize: 'var(--fs-body)',
    },
    primary: {
      ...accentScale,
      color: 'var(--accent)',
      contrastColor: 'var(--accent-on)',
      hoverColor: 'var(--accent-hover)',
      activeColor: 'var(--accent-press)',
    },
    surface: surfaceScale,
    formField: {
      // Vertical padding derived from --h-md so every input/select/button is
      // exactly one control height (32px) at --fs-body. Radius stays Aura.
      paddingY: 'calc((var(--h-md) - var(--fs-body) * var(--lh-body) - 2px) / 2)',
      background: '{surface.0}',
      disabledBackground: '{surface.100}',
      filledBackground: '{surface.50}',
      filledHoverBackground: '{surface.50}',
      filledFocusBackground: '{surface.0}',
      borderColor: '{surface.300}',
      hoverBorderColor: '{surface.400}',
      focusBorderColor: '{primary.color}',
      invalidBorderColor: 'var(--danger)',
      color: '{surface.800}',
      disabledColor: '{surface.500}',
      placeholderColor: '{surface.400}',
      invalidPlaceholderColor: 'var(--danger)',
      floatLabelColor: '{surface.500}',
      floatLabelFocusColor: '{primary.color}',
      floatLabelActiveColor: '{surface.500}',
      floatLabelInvalidColor: 'var(--danger)',
      iconColor: '{surface.500}',
      shadow: 'var(--e-control)',
      // Soft accent halo on focus (Aura ships none for fields).
      focusRing: {
        width: '0',
        style: 'none',
        color: 'transparent',
        offset: '0',
        shadow: 'var(--ring)',
      },
    },
    content: {
      background: '{surface.0}',
      hoverBackground: '{surface.50}',
      borderColor: '{surface.200}',
      color: '{text.color}',
      hoverColor: '{text.hover.color}',
    },
    text: {
      color: '{surface.800}',
      hoverColor: '{surface.900}',
      mutedColor: '{surface.500}',
      hoverMutedColor: '{surface.600}',
    },
    list: {
      option: {
        focusBackground: '{surface.100}',
        color: '{text.color}',
        focusColor: '{text.hover.color}',
        icon: {
          color: '{surface.500}',
        },
      },
    },
    highlight: {
      background: 'var(--accent-tint)',
      focusBackground: 'var(--selection)',
      color: 'var(--accent)',
      focusColor: 'var(--accent-hover)',
    },
    // Ink-tinted scrim instead of pure black (theme.css --mask flips for dark).
    mask: {
      background: 'var(--mask)',
    },
    // Elevation comes from the design tokens so dark mode gets deeper shadows.
    overlay: {
      select: {
        shadow: 'var(--e-popover)',
      },
      popover: {
        shadow: 'var(--e-popover)',
      },
      modal: {
        // Brand surfaces only — padding/radius stay Aura defaults.
        background: '{surface.0}',
        borderColor: '{surface.200}',
        color: '{text.color}',
        shadow: 'var(--e-modal)',
      },
    },
  },
  components: {
    // Enterprise table header: quieter caption row so data reads first.
    datatable: {
      headerCell: {
        background: 'var(--table-header)',
        color: 'var(--table-head-text)',
        hoverColor: '{text.color}',
        padding: '0 var(--table-cell-px)',
      },
      row: {
        color: 'var(--table-text)',
        hoverColor: '{text.color}',
      },
      bodyCell: {
        padding: '0.375rem var(--table-cell-px)',
      },
    },
    button: {
      // Secondary = the "white button": readable label, control border.
      outlined: {
        secondary: {
          borderColor: '{surface.300}',
          color: '{surface.700}',
          hoverBackground: '{surface.50}',
        },
      },
      text: {
        secondary: {
          color: '{surface.600}',
        },
      },
    },
    paginator: {
      // Sits inside .list-paginator, which owns the band padding.
      root: {
        padding: '0',
        background: 'transparent',
      },
      navButton: {
        width: 'var(--h-md)',
        height: 'var(--h-md)',
      },
    },
  },
});
