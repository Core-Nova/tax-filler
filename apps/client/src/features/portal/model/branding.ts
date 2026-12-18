import { AA_TEXT, HEX_COLOUR, contrastRatio } from '../../../theme/contrast';
import type { PortalBranding } from './types';

export { AA_TEXT, contrastRatio, onColourFor } from '../../../theme/contrast';

/** The colours of the portal header: the firm's pair only when it is well formed and reaches AA, else none. */
export function headerColours(
  branding: PortalBranding | null | undefined,
): { background: string; text: string } | null {
  const accent = branding?.accentColour;
  const text = branding?.onAccentColour;
  if (!accent || !text || !HEX_COLOUR.test(accent) || !HEX_COLOUR.test(text)) return null;
  return contrastRatio(accent, text) >= AA_TEXT ? { background: accent, text } : null;
}

/** Whether the firm set anything to show (a name, a colour pair or a logo). */
export function hasBranding(branding: PortalBranding | null | undefined): boolean {
  return Boolean(branding?.displayName || branding?.logo || headerColours(branding));
}

/** A logo address the app may show: a PNG or JPEG `data:` address only. */
export function logoUri(branding: PortalBranding | null | undefined): string | null {
  const logo = branding?.logo;
  return logo && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(logo) ? logo : null;
}
