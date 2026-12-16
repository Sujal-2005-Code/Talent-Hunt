/**
 * Talent Hunt — Strictly Protected Design System Tokens
 *
 * Visual rule: BLACK AND WHITE UI + NATURALLY COLOURED TALENT CONTENT.
 * Do not modify approved palette hex values or introduce colourful UI accents
 * without explicit founder approval.
 */

export const TALENT_HUNT_COLORS = {
  white: '#FFFFFF',
  primaryText: '#111111',
  black: '#000000',
  secondaryText: '#737373',
  cardBackground: '#FAFAFA',
  border: '#E5E5E5',
  mutedBackground: '#F5F5F5',
} as const;

export const APPROVED_UI_HEX_PALETTE = [
  '#FFFFFF',
  '#111111',
  '#000000',
  '#737373',
  '#FAFAFA',
  '#E5E5E5',
  '#F5F5F5',
] as const;

export const TALENT_HUNT_TYPOGRAPHY = {
  fontFamily: {
    sans: 'var(--font-inter), ui-sans-serif, system-ui, -apple-system, sans-serif',
  },
  scale: {
    display: {
      fontSize: '2.5rem',
      lineHeight: '1.1',
      letterSpacing: '-0.025em',
      fontWeight: '600',
    },
    h1: {
      fontSize: '2rem',
      lineHeight: '1.15',
      letterSpacing: '-0.02em',
      fontWeight: '600',
    },
    h2: {
      fontSize: '1.5rem',
      lineHeight: '1.25',
      letterSpacing: '-0.015em',
      fontWeight: '600',
    },
    h3: {
      fontSize: '1.125rem',
      lineHeight: '1.35',
      letterSpacing: '-0.01em',
      fontWeight: '600',
    },
    body: {
      fontSize: '1rem',
      lineHeight: '1.6',
      letterSpacing: '0em',
      fontWeight: '400',
    },
    bodySm: {
      fontSize: '0.875rem',
      lineHeight: '1.5',
      letterSpacing: '0em',
      fontWeight: '400',
    },
    caption: {
      fontSize: '0.75rem',
      lineHeight: '1.4',
      letterSpacing: '0.01em',
      fontWeight: '500',
    },
    overline: {
      fontSize: '0.75rem',
      lineHeight: '1.3',
      letterSpacing: '0.16em',
      fontWeight: '500',
    },
  },
} as const;

export const TALENT_HUNT_RADII = {
  sm: '0.25rem',
  md: '0.375rem',
  lg: '0.5rem',
} as const;

export const TALENT_HUNT_SHADOWS = {
  none: 'none',
  subtle: '0 1px 2px 0 rgba(0, 0, 0, 0.04)',
  card: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
} as const;

export const TALENT_HUNT_SPACING = {
  sectionY: '4rem',
  containerMax: '72rem',
  cardPadding: '1.5rem',
  gridGap: '1.5rem',
} as const;
