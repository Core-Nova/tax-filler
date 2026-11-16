/** Mara, the guide: an original flat drawing, not a photo. Data only, so it is testable. */

/** Avatar sizes of the design language: progress bar end, question screen, greeting screen. */
export const AVATAR_SIZES = [28, 56, 96] as const;
export type AvatarSize = (typeof AVATAR_SIZES)[number];

export type AvatarVariant = 'light' | 'dark';

export interface AvatarColors {
  /** Disc behind the figure. */
  disc: string;
  hair: string;
  skin: string;
  skinShade: string;
  shirt: string;
  cheek: string;
  mouth: string;
  eye: string;
  earring: string;
}

/** Indigo and lilac tones; the dark variant swaps the disc and shirt for the dark brand. */
export const AVATAR_COLORS: Record<AvatarVariant, AvatarColors> = {
  light: {
    disc: '#E0E4FB',
    hair: '#2B2A5A',
    skin: '#F3CBA8',
    skinShade: '#E6B28D',
    shirt: '#4338CA',
    cheek: '#F29C95',
    mouth: '#9A4B3C',
    eye: '#1B1F3B',
    earring: '#F4B740',
  },
  dark: {
    disc: '#272B52',
    hair: '#7B6FC2',
    skin: '#E9BE9A',
    skinShade: '#D6A07B',
    shirt: '#A5B4FC',
    cheek: '#E58C86',
    mouth: '#8A4033',
    eye: '#12131F',
    earring: '#F4B740',
  },
};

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
