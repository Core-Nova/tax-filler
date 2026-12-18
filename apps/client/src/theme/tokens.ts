/**
 * Design tokens from the design document, tab "UI 3 · Design language" (revision 2026-11-16,
 * Indigo palette). Components never hard-code a colour, size or radius: they read these.
 */

/** The design's named palette. The semantic `palette` below is built from it. */
export const named = {
  light: {
    ink: '#1B1F3B',
    slate: '#585D70',
    indigo: '#4338CA',
    deepIndigo: '#3730A3',
    lilacWash: '#EEF0FD',
    paper: '#FAF9F6',
    white: '#FFFFFF',
    heather: '#898DAD',
    mist: '#E3E5EC',
    sun: '#F4B740',
    sunWash: '#FEF3D6',
    leaf: '#15803D',
    amber: '#B45309',
    brick: '#B91C1C',
    plum: '#6B21A8',
  },
  dark: {
    night: '#12131F',
    dusk: '#1C1E2E',
    frost: '#ECEDF7',
    haze: '#A3A6BD',
    periwinkle: '#A5B4FC',
    palePeriwinkle: '#C7D2FE',
    deepIndigoWash: '#272B52',
    dimHeather: '#7C80A0',
    // the design document gives no dark divider colour; this one is our assumption
    dividerDusk: '#2E3150',
    duskGold: '#3A2E12',
    sun: '#F4B740',
    lightLeaf: '#4ADE80',
    lightAmber: '#FB923C',
    lightBrick: '#F87171',
    lavender: '#D8B4FE',
  },
} as const;

const l = named.light;
const d = named.dark;

/** Semantic tokens: what components read. */
export const palette = {
  light: {
    text: l.ink,
    textSecondary: l.slate,
    brand: l.indigo,
    brandPressed: l.deepIndigo,
    brandTint: l.lilacWash,
    onBrand: l.white,
    background: l.paper,
    surface: l.white,
    border: l.mist,
    outline: l.heather,
    goodNews: l.sun,
    goodNewsTint: l.sunWash,
    success: l.leaf,
    warning: l.amber,
    error: l.brick,
    acting: l.plum,
    onActing: l.white,
  },
  dark: {
    text: d.frost,
    textSecondary: d.haze,
    brand: d.periwinkle,
    brandPressed: d.palePeriwinkle,
    brandTint: d.deepIndigoWash,
    onBrand: d.night,
    background: d.night,
    surface: d.dusk,
    border: d.dividerDusk,
    outline: d.dimHeather,
    goodNews: d.sun,
    goodNewsTint: d.duskGold,
    success: d.lightLeaf,
    warning: d.lightAmber,
    error: d.lightBrick,
    acting: d.lavender,
    onActing: d.night,
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type Colors = { [K in keyof (typeof palette)['light']]: string };

/** Elevation of an answer tile: 0 4 12 rgba(27,31,59,0.06). */
export const tileShadow = {
  shadowColor: '#1B1F3B',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.06,
  shadowRadius: 12,
  elevation: 1,
  boxShadow: '0 4px 12px rgba(27, 31, 59, 0.06)',
} as const;

/** Colours that do not follow the light/dark theme: scrims over content and a scanned page. */
export const fixed = {
  captureScrim: 'rgba(0,0,0,0.4)',
  helpScrim: 'rgba(18, 19, 31, 0.45)',
  /** A scanned page is shown as it is, in the same colours in both themes. */
  scanPage: '#FFFFFF',
  scanPageInk: '#14213D',
  scanHighlight: 'rgba(15,118,110,0.12)',
  /** The live camera screen: black behind the preview, a bright outline on the found page, translucent bars for the controls. */
  scanBackdrop: '#000000',
  scanOutline: '#2DD4BF',
  scanOutlineFill: 'rgba(45,212,191,0.18)',
  scanBar: 'rgba(0,0,0,0.6)',
  scanInk: '#FFFFFF',
  scanShutter: '#FFFFFF',
  scanSelected: '#2DD4BF',
} as const;

export const type = {
  /** Question heading on phones. Source Serif 4 carries Cyrillic. */
  question: { fontSize: 24, lineHeight: 30, fontFamily: 'SourceSerif4_700Bold' },
  /** Question heading from the desktop breakpoint. */
  questionLarge: { fontSize: 30, lineHeight: 38, fontFamily: 'SourceSerif4_700Bold' },
  /** The guide's greeting on a new return. */
  greeting: { fontSize: 28, lineHeight: 34, fontFamily: 'SourceSerif4_700Bold' },
  title: { fontSize: 22, lineHeight: 28, fontFamily: 'Inter_700Bold' },
  amountLarge: { fontSize: 32, lineHeight: 36, fontFamily: 'Inter_700Bold' },
  answer: { fontSize: 18, lineHeight: 24, fontFamily: 'Inter_600SemiBold' },
  /** Label of an answer tile. */
  tile: { fontSize: 18, lineHeight: 24, fontFamily: 'Inter_500Medium' },
  body: { fontSize: 17, lineHeight: 24, fontFamily: 'Inter_400Regular' },
  label: { fontSize: 15, lineHeight: 20, fontFamily: 'Inter_500Medium' },
  caption: { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_400Regular' },
} as const;

export type TypeVariant = keyof typeof type;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { xs: 4, card: 16, input: 12, tile: 12, pill: 999 } as const;

/** Border widths: a hairline divider, the resting and the emphasised outline of a field or tile, a highlight frame. */
export const stroke = { hairline: 1, regular: 1.5, strong: 2, frame: 3 } as const;

export const size = {
  /** Hard floor for any tap target (HIG 44 pt); `touchTarget` is the comfortable default. */
  minTapTarget: 44,
  touchTarget: 48,
  answerButton: 60,
  tile: 64,
  progressBar: 8,
  primaryButton: 56,
  input: 56,
  screenPadding: 20,
  contentWidth: 640,
  phoneColumn: 560,
  /** A `wide` page on a tablet (600 to 1023 px): wider than the phone column, narrower than the desktop's wide column. */
  tabletColumn: 720,
  wideColumn: 1120,
  /** Questionnaire frame from 1024 px: the stage list on the left and the side panel on the right. */
  stageList: 240,
  sidePanel: 280,
  /** The primary button of the questionnaire frame (tablet and desktop). */
  frameButton: 320,
} as const;

/**
 * `tablet` and `desktop` switch the layouts of the screens; `frame` is where the questionnaire frame has room for three
 * columns without squeezing the question under `phoneColumn`: stage list + phone column + side panel + two gaps + two
 * margins (1168). A 1024 px landscape tablet is above `desktop` but below `frame`, so it keeps the tablet frame.
 */
export const breakpoints = { tablet: 600, desktop: 1024, frame: 1168 } as const;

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
