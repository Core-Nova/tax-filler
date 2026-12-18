/**
 * WCAG 2.2 contrast for colours a firm chooses (AF27, the portal accent): the maths, and the two text colours
 * practice-service picks from. Kept with the theme because they are colours; features import them from here.
 */
/** WCAG AA for normal text. */
export const AA_TEXT = 4.5;

export const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

/** Relative luminance of `#rrggbb` (WCAG 2.2). */
export function luminance(hex: string): number {
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** The contrast ratio of two `#rrggbb` colours, 1 to 21. */
export function contrastRatio(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The text colours practice-service picks from (AF27). */
export const ON_LIGHT = '#ffffff';
export const ON_DARK = '#111111';

/**
 * The text colour practice-service will pick for [accent] (white or near-black, whichever contrasts more) and its
 * ratio; `ok` false when neither reaches AA, so the settings card can say so before saving. Null for a malformed colour.
 */
export function onColourFor(accent: string): { text: string; ratio: number; ok: boolean } | null {
  if (!HEX_COLOUR.test(accent)) return null;
  const light = contrastRatio(accent, ON_LIGHT);
  const dark = contrastRatio(accent, ON_DARK);
  const text = light >= dark ? ON_LIGHT : ON_DARK;
  const ratio = Math.max(light, dark);
  return { text, ratio, ok: ratio >= AA_TEXT };
}
