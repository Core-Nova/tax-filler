/**
 * Design tokens from the design document, tab "UI 3 · Design language".
 * Components never hard-code a colour, size or radius: they read these.
 */
export const palette = {
  light: {
    text: '#14213D',
    textSecondary: '#5B6472',
    brand: '#0F766E',
    brandPressed: '#115E59',
    brandTint: '#E6F4F1',
    onBrand: '#FFFFFF',
    background: '#FAFAF7',
    surface: '#FFFFFF',
    border: '#E3E5E0',
    outline: '#868E96',
    goodNews: '#F4B740',
    goodNewsTint: '#FEF3D6',
    success: '#15803D',
    warning: '#B45309',
    error: '#B91C1C',
  },
  dark: {
    text: '#ECF1EE',
    textSecondary: '#9AA7A1',
    brand: '#2DD4BF',
    brandPressed: '#5EEAD4',
    brandTint: '#12332E',
    onBrand: '#0E1512',
    background: '#0E1512',
    surface: '#17201C',
    border: '#2A3631',
    outline: '#7A8A82',
    goodNews: '#F4B740',
    goodNewsTint: '#3A2E12',
    success: '#4ADE80',
    warning: '#FB923C',
    error: '#F87171',
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type Colors = { [K in keyof (typeof palette)['light']]: string };

export const type = {
  question: { fontSize: 26, lineHeight: 32, fontFamily: 'Inter_700Bold' },
  title: { fontSize: 22, lineHeight: 28, fontFamily: 'Inter_700Bold' },
  amountLarge: { fontSize: 32, lineHeight: 36, fontFamily: 'Inter_700Bold' },
  answer: { fontSize: 18, lineHeight: 24, fontFamily: 'Inter_600SemiBold' },
  body: { fontSize: 17, lineHeight: 24, fontFamily: 'Inter_400Regular' },
  label: { fontSize: 15, lineHeight: 20, fontFamily: 'Inter_500Medium' },
  caption: { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_400Regular' },
} as const;

export type TypeVariant = keyof typeof type;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { card: 16, input: 12, pill: 999 } as const;

export const size = {
  touchTarget: 48,
  answerButton: 60,
  primaryButton: 56,
  input: 56,
  screenPadding: 20,
  contentWidth: 640,
  phoneColumn: 560,
} as const;

export const breakpoints = { tablet: 600, desktop: 1024 } as const;

export const motion = { durationMs: 200 } as const;

// ---- contrast, used by the token tests and available for runtime checks --------------------

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
}

/** WCAG contrast ratio between two colours given as #RRGGBB. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
