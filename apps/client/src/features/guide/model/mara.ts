/** Mara, the guide: an original flat drawing, not a photo. Data only, so it is testable. */

/** Avatar sizes of the design language: progress bar end, question screen, greeting screen. */
export const AVATAR_SIZES = [28, 56, 96] as const;
export type AvatarSize = (typeof AVATAR_SIZES)[number];

import type { AvatarVariant } from '../../../theme/avatar';
export { AVATAR_COLORS, type AvatarColors, type AvatarVariant } from '../../../theme/avatar';

/** Drawing space; every size scales this viewBox. */
export const AVATAR_VIEW_BOX = '0 0 96 96';

/** Paths of the figure, back to front, in the 96 by 96 drawing space. */
export const AVATAR_PATHS = {
  hairBack:
    'M26 50 C24 28 36 18 48 18 C60 18 72 28 70 50 C70 62 66 70 62 72 L34 72 C30 70 26 62 26 50 Z',
  shirt: 'M12 96 C12 80 28 72 48 72 C68 72 84 80 84 96 Z',
  neck: 'M42 58 H54 V76 Q48 80 42 76 Z',
  neckline: 'M39 73 Q48 88 57 73 Q48 78 39 73 Z',
  fringe: 'M31 45 C30 30 40 24 50 24 C62 24 67 34 65 45 C60 38 52 34 44 33 C38 34 33 38 31 45 Z',
  smile: 'M42.5 55 Q48 60 53.5 55',
} as const;

/** Picks the variant from the system colour scheme. */
export function variantFor(scheme: 'light' | 'dark' | null | undefined): AvatarVariant {
  return scheme === 'dark' ? 'dark' : 'light';
}
