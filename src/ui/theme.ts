import type { Dimension } from '@/domain/types';

export interface Palette {
  canvas: string;
  surface: string;
  elevated: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  success: string;
  warning: string;
  danger: string;
  border: string;
  overlay: string;
  heroA: string;
  heroB: string;
}

/** Design tokens: graphite, bone, sage and brass. Contrast is verified by tests/unit/theme.test.ts. */
export const DARK: Palette = {
  canvas: '#111513',
  surface: '#1C2320',
  elevated: '#27312C',
  text: '#F3F0E7',
  muted: '#B9C4BA',
  accent: '#D0B06D',
  accentText: '#111513',
  success: '#87C4A0',
  warning: '#E4BA75',
  danger: '#F1A2A2',
  border: '#33403A',
  overlay: 'rgba(8,10,9,0.72)',
  heroA: '#1E2A24',
  heroB: '#0D100F',
};

export const LIGHT: Palette = {
  canvas: '#F5F3ED',
  surface: '#FFFFFF',
  elevated: '#ECE8DE',
  text: '#202820',
  muted: '#526159',
  accent: '#755A25',
  accentText: '#FFFFFF',
  success: '#2F6B4A',
  warning: '#7A5414',
  danger: '#9E2B2B',
  border: '#D9D3C4',
  overlay: 'rgba(32,40,32,0.45)',
  heroA: '#E7E1D2',
  heroB: '#F5F3ED',
};

/** Muted, documentary-style hue per dimension (used for glyphs and bars, never as the only signal). */
export const DIMENSION_COLORS: Record<'dark' | 'light', Record<Dimension, string>> = {
  dark: {
    physical: '#C9967A',
    cognitive: '#9DB3D1',
    discipline: '#D0B06D',
    social: '#C7A1C2',
    career: '#A9C08B',
    financial: '#8FC3B7',
    emotional: '#D6A6A0',
    lifestyle: '#B8B08E',
  },
  light: {
    physical: '#8A4B2E',
    cognitive: '#34557F',
    discipline: '#755A25',
    social: '#7A3F73',
    career: '#4A6A2A',
    financial: '#1F6B5E',
    emotional: '#8E3F38',
    lifestyle: '#5E5634',
  },
};

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const RADIUS = { sm: 12, md: 16, lg: 20, pill: 999 } as const;
export const TYPE = { caption: 12, small: 14, body: 16, lead: 20, title: 28, display: 36 } as const;
export const MIN_TOUCH = 44;

/** WCAG relative luminance contrast ratio. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const h = hex.replace('#', '');
    const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
  };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}
