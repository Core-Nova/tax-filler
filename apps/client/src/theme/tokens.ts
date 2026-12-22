/**
 * Design tokens: the "Calm professional" direction (owner decision 2026-12-22, DM08), one set for the taxpayer screens
 * and the firm workspace. Source: docs/demo/firm-workspace-v2.html (its CSS custom properties). Components never
 * hard-code a colour, size or radius: they read these.
 */

/** The direction's named palette (the demo's custom property in brackets). The semantic `palette` is built from it. */
export const named = {
  light: {
    /** --fg */
    ink: '#151A24',
    /** --muted */
    slate: '#5B6475',
    /** --accent */
    accent: '#2B59C3',
    /** the accent pressed: not in the demo, a deeper step of the same blue (our assumption) */
    deepAccent: '#22479C',
    /** --accentbg, --sel */
    accentWash: '#E8EEFB',
    /** --bg */
    canvas: '#F5F6F8',
    /** --surface */
    white: '#FFFFFF',
    /** --surface2 */
    mist: '#EEF0F4',
    /** --line */
    line: '#E1E4EA',
    /** a field's outline: not in the demo (its fields use --line); darker so it reaches 3:1 (our assumption) */
    steel: '#858D9C',
    sun: '#F4B740',
    /** --warnbg */
    sunWash: '#FBF0DC',
    /** --ok */
    leaf: '#1D7A46',
    /** --warn */
    amber: '#9A5B00',
    /** --bad */
    brick: '#B42318',
    /** acting for a client: kept from the earlier palette */
    plum: '#6B21A8',
  },
  dark: {
    /** --bg */
    night: '#0E1218',
    /** --surface */
    dusk: '#151A22',
    /** --surface2 */
    duskRaised: '#1B2230',
    /** --fg */
    frost: '#E5E8EE',
    /** --muted */
    haze: '#8E97A8',
    /** --accent */
    sky: '#7096FF',
    /** the accent pressed (our assumption) */
    paleSky: '#94B0FF',
    /** --accentfg */
    deepNight: '#0C1220',
    /** --accentbg */
    skyWash: '#1C2745',
    /** a field's outline (our assumption, 3:1 on the surface) */
    dimSteel: '#6B7486',
    /** --line */
    dividerDusk: '#262E3C',
    /** --warnbg */
    duskGold: '#33270F',
    sun: '#F4B740',
    /** --ok */
    lightLeaf: '#5FD193',
    /** --warn */
    lightAmber: '#F0B552',
    /** --bad */
    lightBrick: '#FF8A80',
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
    brand: l.accent,
    brandPressed: l.deepAccent,
    brandTint: l.accentWash,
    onBrand: l.white,
    background: l.canvas,
    surface: l.white,
    /** A second surface: table heads, a hovered row, a muted chip, the search field of a top bar. */
    surfaceMuted: l.mist,
    border: l.line,
    outline: l.steel,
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
    brand: d.sky,
    brandPressed: d.paleSky,
    brandTint: d.skyWash,
    onBrand: d.deepNight,
    background: d.night,
    surface: d.dusk,
    surfaceMuted: d.duskRaised,
    border: d.dividerDusk,
    outline: d.dimSteel,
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

/** Elevation of a panel or an answer tile, as the direction draws its panels: 0 1 2 rgba(16,24,40,0.05). */
export const tileShadow = {
  shadowColor: '#101828',
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.05,
  shadowRadius: 2,
  elevation: 1,
  boxShadow: '0 1px 2px rgba(16, 24, 40, 0.05)',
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
  /** Question heading on phones. The direction uses Inter for headings too (it carries Cyrillic). */
  question: { fontSize: 24, lineHeight: 30, fontFamily: 'Inter_700Bold' },
  /** Question heading from the desktop breakpoint. */
  questionLarge: { fontSize: 30, lineHeight: 38, fontFamily: 'Inter_700Bold' },
  /** The guide's greeting on a new return. */
  greeting: { fontSize: 28, lineHeight: 34, fontFamily: 'Inter_700Bold' },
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

/** Radii of the direction: a panel (--r) and a control (--rs); a pill stays for chips and badges. */
export const radius = { xs: 4, card: 8, input: 6, tile: 8, button: 6, pill: 999 } as const;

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
  /** The left sidebar of a workspace frame (firm and taxpayer), as in the direction's `.pro .side`. */
  sidebar: 232,
  /** The widest the main column of a workspace frame gets (the direction's `.pro .content`). */
  frameContent: 1400,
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
